import "server-only";
import {Types,type ClientSession,type PipelineStage} from "mongoose";
import {LedgerEntry,FinanceAccount} from "./models";
import {MasterError} from "../masters/access";
import {allowNegativeBalance} from "./policy";
export const oid=(id:string)=>new Types.ObjectId(id);
export function accountMatch(org:Types.ObjectId,account:Types.ObjectId){
 return {organizationId:org,$or:[{accountId:account},{toAccountId:account}]};
}
export function deltaExpression(account:Types.ObjectId){
 const amount={$toDecimal:{$toLong:"$amountPaise"}};
 return {$cond:[{$eq:["$status","void"]},{$toDecimal:0},{$cond:[{$or:[{$eq:["$toAccountId",account]},{$eq:["$kind","in"]}]},amount,{$multiply:[-1,amount]}]}]};
}
export function runningStages(account:Types.ObjectId):PipelineStage[]{
 return [{$set:{delta:deltaExpression(account)}},{$setWindowFields:{sortBy:{date:1,createdAt:1,_id:1},output:{runningDelta:{$sum:"$delta",window:{documents:["unbounded","current"]}}}}}];
}
export async function assertAccountBalances(organizationId:string,ids:string[],session:ClientSession){
 for(const id of [...new Set(ids)]){
  const account=await FinanceAccount.findOne({_id:id,organizationId}).session(session);
  if(!account)throw new MasterError("finance_account_unavailable");
  if(allowNegativeBalance)continue;
  const [r]=await LedgerEntry.aggregate<{min:Types.Decimal128}>([
   {$match:{...accountMatch(oid(organizationId),oid(id)),status:"posted"}},
   ...runningStages(oid(id)),{$group:{_id:null,min:{$min:"$runningDelta"}}},
  ]).session(session);
  if(BigInt(account.openingBalancePaise)+BigInt(r?.min.toString()??"0")<BigInt(0))throw new MasterError("finance_insufficient_balance");
 }
}
export async function accountFlows(org:Types.ObjectId,ids:Types.ObjectId[]){
 if(!ids.length)return new Map<string,{credit:bigint;debit:bigint}>();
 const rows=await LedgerEntry.aggregate<{_id:Types.ObjectId;credit:Types.Decimal128;debit:Types.Decimal128}>([
  {$match:{organizationId:org,status:"posted",$or:[{accountId:{$in:ids}},{toAccountId:{$in:ids}}]}},
  {$project:{legs:{$concatArrays:[[{accountId:"$accountId",credit:{$cond:[{$eq:["$kind","in"]},"$amountPaise",0]},debit:{$cond:[{$eq:["$kind","in"]},0,"$amountPaise"]}}],{$cond:[{$eq:["$kind","transfer"]},[{accountId:"$toAccountId",credit:"$amountPaise",debit:0}],[]]}]}}},
  {$unwind:"$legs"},{$match:{"legs.accountId":{$in:ids}}},
  {$group:{_id:"$legs.accountId",credit:{$sum:{$toDecimal:{$toLong:"$legs.credit"}}},debit:{$sum:{$toDecimal:{$toLong:"$legs.debit"}}}}},
 ]);
 return new Map(rows.map(r=>[String(r._id),{credit:BigInt(r.credit.toString()),debit:BigInt(r.debit.toString())}]));
}
