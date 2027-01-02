import "server-only";
import {Types,type PipelineStage} from "mongoose";
import {FinanceAccount,FinanceCategory,LedgerEntry,LedgerPosting,WorkerPayment,LabourPayment} from "./models";
import {Worker} from "../labor/models";
import {Site} from "../masters/models";
import {Attendance} from "../attendance/models";
import {hasPermission} from "../auth/session";
import type {TenantContext} from "../masters/access";
import {financeCompanyScope,canListLedger,canListPayroll} from "./access";
import {oid,accountFlows,accountMatch,runningStages} from "./balances";
import {safeSearch,searchPattern,dateOnlySchema} from "../masters/policy";
import {indiaToday} from "../billing/read";
import {payrollBalance,type AccountType,type EntryKind,type EntrySource,type PaymentType,type PaymentMode} from "./policy";
export type AccountOption={id:string;name:string;type:AccountType;siteId:string;active:boolean;balance:string;credit:string;debit:string;openingBalancePaise:number;openingDate:string;last4:string;ifsc:string;revision:number};
export type CategoryOption={id:string;name:string;kind:"in"|"out";active:boolean;revision:number};
export type SiteOption={id:string;name:string;archived:boolean};
export async function financeSites(ctx:TenantContext){
 if(!hasPermission(ctx,"accounts.view"))return [];
 const docs=await Site.find({organizationId:ctx.organization._id,...(ctx.owner||ctx.membership.siteAccess==="all"?{}:{_id:{$in:ctx.membership.assignedSiteIds}})}).select("name archived").sort({name:1}).lean();
 return docs.map(s=>({id:String(s._id),name:s.name,archived:s.archived}));
}
export async function accountOptions(ctx:TenantContext):Promise<AccountOption[]>{
 const docs=await FinanceAccount.find(financeCompanyScope(ctx,"accounts.view")).sort({active:-1,name:1,_id:1}).lean();
 const flows=await accountFlows(ctx.organization._id,docs.map(a=>a._id));
 return docs.map(a=>{const f=flows.get(String(a._id))??{credit:BigInt(0),debit:BigInt(0)};return {id:String(a._id),name:a.name,type:a.type,siteId:String(a.siteId??""),active:a.active,balance:String(BigInt(a.openingBalancePaise)+f.credit-f.debit),credit:String(f.credit),debit:String(f.debit),openingBalancePaise:a.openingBalancePaise,openingDate:a.openingDate,last4:a.last4,ifsc:a.ifsc,revision:a.revision};});
}
export async function categoryOptions(ctx:TenantContext):Promise<CategoryOption[]>{
 if(!canListLedger(ctx))return [];
 return (await FinanceCategory.find({organizationId:ctx.organization._id}).sort({kind:1,name:1}).lean()).map(c=>({id:String(c._id),name:c.name,kind:c.kind,active:c.active,revision:c.revision}));
}
export type EntryValues={id:string;creationKey:string;revision:number;kind:EntryKind;source:EntrySource;date:string;amountPaise:number;accountId:string;toAccountId:string;siteId:string;category:string;party:string;reference:string;title:string;note:string;status:"posted"|"void";voidReason:string;workerId:string;workerPaymentId:string;paymentType:PaymentType|"";mode:PaymentMode|"";runningBalance?:string;createdAt?:string;createdBy?:string};
type LeanEntry={
 _id:Types.ObjectId;creationKey:string;revision:number;kind:EntryKind;source:EntrySource;date:string;amountPaise:number;accountId:Types.ObjectId;toAccountId?:Types.ObjectId|null;siteId?:Types.ObjectId|null;categoryCode?:string;customCategoryId?:Types.ObjectId|null;party:string;reference:string;title?:string;note:string;createdAt?:Date;createdBy?:Types.ObjectId;status:"posted"|"void";voidReason:string;workerPaymentId?:Types.ObjectId|null;runningDelta?:Types.Decimal128;
};
type PaymentLink={_id:Types.ObjectId;workerId:Types.ObjectId;type:PaymentType;mode:PaymentMode};
function entryDto(e:LeanEntry,pay?:PaymentLink,opening?:number):EntryValues{
 return {id:String(e._id),creationKey:e.creationKey,revision:e.revision,kind:e.kind,source:e.source,date:e.date,amountPaise:e.amountPaise,accountId:String(e.accountId),toAccountId:String(e.toAccountId??""),siteId:String(e.siteId??""),category:e.categoryCode==="custom"?String(e.customCategoryId??""):e.categoryCode??"",party:e.party,reference:e.reference,title:e.title??"",note:e.note,status:e.status,voidReason:e.voidReason,workerId:String(pay?.workerId??""),workerPaymentId:String(e.workerPaymentId??""),paymentType:pay?.type??"",mode:pay?.mode??"",createdAt:e.createdAt?.toISOString(),createdBy:String(e.createdBy??""),runningBalance:opening===undefined||e.status==="void"||!e.runningDelta?undefined:String(BigInt(opening)+BigInt(e.runningDelta.toString()))};
}
export type LedgerFilters={account:string;site:string;kind:string;category:string;source:string;status:string;from:string;to:string;q:string};
export function ledgerFilters(raw:Record<string,unknown>,accounts:AccountOption[],sites:SiteOption[],categories:CategoryOption[]):LedgerFilters{
 const str=(k:string)=>typeof raw[k]==="string"?String(raw[k]):"";
 const date=(k:string)=>dateOnlySchema.safeParse(raw[k]).success&&str(k)<=indiaToday()?str(k):"";
 const account=str("account"),site=str("site"),category=str("category"),kind=str("kind"),source=str("source"),status=str("status");
 const from=date("from"),to=date("to");
 return {account:accounts.some(a=>a.id===account)?account:"",site:site==="company"||sites.some(s=>s.id===site)?site:"",kind:["in","out","transfer"].includes(kind)?kind:"",category:/^[a-z_]+$/.test(category)||categories.some(c=>c.id===category)?category:"",source:["manual","worker"].includes(source)?source:"",status:status==="void"||status==="all"?status:"posted",from,to:to&&from&&to<from?from:to,q:safeSearch(raw.q)};
}
export function bankStatementFilters(raw:Record<string,unknown>,accounts:AccountOption[]):LedgerFilters{
 const f=ledgerFilters({account:raw.account,from:raw.from,to:raw.to,q:raw.q,kind:raw.kind,status:"all"},accounts,[],[]);
 return {...f,account:f.account||accounts.find(a=>a.active)?.id||accounts[0]?.id||""};
}
export async function ledgerRead(ctx:TenantContext,f:LedgerFilters,accounts:AccountOption[],categories:CategoryOption[],page:number,size:number){
 if(!canListLedger(ctx))return {rows:[],total:0,cashIn:"0",cashOut:"0"};
 const org=ctx.organization._id,account=accounts.find(a=>a.id===f.account);
 const match:Record<string,unknown>[]=[];
 if(f.site)match.push({siteId:f.site==="company"?null:oid(f.site)});
 if(f.kind)match.push(account&&f.kind!=="transfer"?{$or:[{kind:f.kind},{kind:"transfer",[f.kind==="in"?"toAccountId":"accountId"]:oid(account.id)}]}:{kind:f.kind});
 if(f.category)match.push(/^[a-f0-9]{24}$/.test(f.category)?{customCategoryId:oid(f.category)}:{categoryCode:f.category});
 if(f.source)match.push({source:f.source});if(f.status!=="all")match.push({status:f.status});
 if(f.from||f.to)match.push({date:{...(f.from?{$gte:f.from}:{}),...(f.to?{$lte:f.to}:{})}});
 if(f.q){
  const q=searchPattern(f.q),regex={$regex:q,$options:"i"};
  const names=accounts.filter(a=>a.name.toLowerCase().includes(f.q.toLowerCase())).map(a=>oid(a.id));
  const cats=categories.filter(c=>c.name.toLowerCase().includes(f.q.toLowerCase())).map(c=>oid(c.id));
  match.push({$or:[{title:regex},{party:regex},{reference:regex},{note:regex},{categoryCode:regex},{accountId:{$in:names}},{toAccountId:{$in:names}},{customCategoryId:{$in:cats}}]});
 }
 const creditKind=account?{$or:[{$eq:["$kind","in"]},{$and:[{$eq:["$kind","transfer"]},{$eq:["$toAccountId",oid(account.id)]}]}]}:{$eq:["$kind","in"]};
 const debitKind=account?{$or:[{$eq:["$kind","out"]},{$and:[{$eq:["$kind","transfer"]},{$eq:["$accountId",oid(account.id)]}]}]}:{$eq:["$kind","out"]};
 const pipeline:PipelineStage[]=[{$match:account?accountMatch(org,oid(account.id)):{organizationId:org}},...(account?runningStages(oid(account.id)):[]),...(match.length?[{$match:{$and:match}}]:[]),
  {$facet:{rows:[{$sort:{date:-1,createdAt:-1,_id:-1}},{$skip:(page-1)*size},{$limit:size}],total:[{$count:"count"}],sum:[{$match:{status:"posted"}},{$group:{_id:null,cashIn:{$sum:{$cond:[creditKind,{$toDecimal:{$toLong:"$amountPaise"}},{$toDecimal:0}]}},cashOut:{$sum:{$cond:[debitKind,{$toDecimal:{$toLong:"$amountPaise"}},{$toDecimal:0}]}}}}]}}
 ];
 const [r]=await LedgerEntry.aggregate<{rows:LeanEntry[];total:{count:number}[];sum:{cashIn:Types.Decimal128;cashOut:Types.Decimal128}[]}>(pipeline).allowDiskUse(true);
 const rows=r?.rows??[];
 // Payment identity and types are private unless caller has full payroll view.
 const links=canListPayroll(ctx)?await WorkerPayment.find({organizationId:org,_id:{$in:rows.map(e=>e.workerPaymentId).filter(Boolean)}}).select("workerId type mode").lean():[];
 return {rows:rows.map(e=>entryDto(e,links.find(p=>String(p._id)===String(e.workerPaymentId)),account?.openingBalancePaise)),total:r?.total[0]?.count??0,cashIn:r?.sum[0]?.cashIn.toString()??"0",cashOut:r?.sum[0]?.cashOut.toString()??"0"};
}
export async function statementSummary(ctx:TenantContext,account:AccountOption,from:string,to:string){
 if(!canListLedger(ctx))throw new Error("no_access");
 const match={organizationId:ctx.organization._id,accountId:oid(account.id)};
 const [r]=await LedgerPosting.aggregate<{before:Types.Decimal128;period:Types.Decimal128}>([{$match:{...match,...(to?{effectiveDate:{$lte:to}}:{})}},{$group:{_id:null,before:{$sum:{$cond:[{$lt:["$effectiveDate",from]},{$toDecimal:{$toLong:"$signedPaise"}},{$toDecimal:0}]}},period:{$sum:{$toDecimal:{$toLong:"$signedPaise"}}}}}]);
 return {opening:String((!to||account.openingDate<=to?BigInt(account.openingBalancePaise):BigInt(0))+BigInt(r?.before.toString()??"0")),closing:String((!to||account.openingDate<=to?BigInt(account.openingBalancePaise):BigInt(0))+BigInt(r?.period.toString()??"0"))};
}
export async function payrollWorkerList(ctx:TenantContext,q:string,page:number,size:number){
 if(!canListPayroll(ctx))return {workers:[],total:0};
 const filter={organizationId:ctx.organization._id,...(q?{name:{$regex:searchPattern(q),$options:"i"}}:{})};
 const [workers,total]=await Promise.all([Worker.find(filter).select("name siteId active joinedOn openingBalancePaise").sort({name:1,_id:1}).skip((page-1)*size).limit(size).lean(),Worker.countDocuments(filter)]);
 const match={organizationId:ctx.organization._id,workerId:{$in:workers.map(w=>w._id)},date:{$lte:indiaToday()}};
 const paidMatch={...match,status:"posted"};
 const [earned,paid]=await Promise.all([
  Attendance.aggregate<{_id:Types.ObjectId;sum:Types.Decimal128}>([{$match:match},{$group:{_id:"$workerId",sum:{$sum:{$toDecimal:{$toLong:"$wagePaise"}}}}}]),
  WorkerPayment.aggregate<{_id:Types.ObjectId;sum:Types.Decimal128}>([{$match:paidMatch},{$unionWith:{coll:LabourPayment.collection.name,pipeline:[{$match:paidMatch}]}},{$group:{_id:"$workerId",sum:{$sum:{$toDecimal:{$toLong:"$amountPaise"}}}}}])
 ]);
 const get=(list:typeof earned,id:Types.ObjectId)=>BigInt(list.find(x=>String(x._id)===String(id))?.sum.toString()??"0");
 return {workers:workers.map(w=>({...w,payable:String((w.joinedOn<=indiaToday()?BigInt(w.openingBalancePaise):BigInt(0))+get(earned,w._id)-get(paid,w._id))})),total};
}
export async function payrollDetails(ctx:TenantContext,workerId:string,from:string,to:string,page:number,size:number){
 if(!canListPayroll(ctx)||!/^[a-f0-9]{24}$/.test(workerId))return null;
 const org=ctx.organization._id,w=await Worker.findOne({_id:workerId,organizationId:org}).lean();if(!w)return null;
 const range={organizationId:org,workerId:w._id,date:{$lte:to}};
 const earned=await Attendance.aggregate<{_id:string;amount:Types.Decimal128}>([{$match:range},{$group:{_id:{$cond:[{$lt:["$date",from]},"before","current"]},amount:{$sum:{$toDecimal:{$toLong:"$wagePaise"}}}}}]);
 const paymentMatch={...range,status:"posted"};
 const paid=await WorkerPayment.aggregate<{_id:string;amount:Types.Decimal128}>([{$match:paymentMatch},{$unionWith:{coll:LabourPayment.collection.name,pipeline:[{$match:paymentMatch}]}},{$group:{_id:{$cond:[{$lt:["$date",from]},"before","current"]},amount:{$sum:{$toDecimal:{$toLong:"$amountPaise"}}}}}]);
 const get=(rows:typeof earned,key:string)=>BigInt(rows.find(r=>r._id===key)?.amount.toString()??"0");
 const balance=payrollBalance(w.joinedOn<=to?BigInt(w.openingBalancePaise):BigInt(0),get(earned,"before"),get(paid,"before"),get(earned,"current"),get(paid,"current"));
 const filter={organizationId:org,workerId:w._id,date:{$gte:from,$lte:to}};
 type HistoryRow={_id:Types.ObjectId;date:string;amountPaise:number;type:PaymentType|"attendance";status:"posted"|"void";revision:number;legacy?:boolean;note?:string;voidReason?:string;attendanceStatus?:string;otHalfHours?:number};
 const [history]=await Attendance.aggregate<{rows:HistoryRow[];total:{count:number}[]}>([
  {$match:filter},{$project:{date:1,createdAt:1,amountPaise:"$wagePaise",type:{$literal:"attendance"},status:{$literal:"posted"},attendanceStatus:"$status",otHalfHours:1,revision:1,note:"$remark"}},
  {$unionWith:{coll:WorkerPayment.collection.name,pipeline:[{$match:filter},{$set:{legacy:true}}]}},
  {$unionWith:{coll:LabourPayment.collection.name,pipeline:[{$match:filter}]}},
  {$facet:{rows:[{$sort:{date:-1,createdAt:-1,_id:-1}},{$skip:(page-1)*size},{$limit:size}],total:[{$count:"count"}]}}
 ]);
 const [byType]=await WorkerPayment.aggregate<{upad:Types.Decimal128;settled:Types.Decimal128}>([{$match:{...filter,status:"posted"}},{$unionWith:{coll:LabourPayment.collection.name,pipeline:[{$match:{...filter,status:"posted"}}]}},{$group:{_id:null,upad:{$sum:{$cond:[{$eq:["$type","upad"]},{$toDecimal:{$toLong:"$amountPaise"}},{$toDecimal:0}]}},settled:{$sum:{$cond:[{$ne:["$type","upad"]},{$toDecimal:{$toLong:"$amountPaise"}},{$toDecimal:0}]}}}}]);
 return {worker:w,balance,upad:byType?.upad.toString()??"0",settled:byType?.settled.toString()??"0",payments:(history?.rows??[]).map(p=>({id:String(p._id),date:p.date,amountPaise:p.amountPaise,type:p.type,status:p.status,revision:p.revision,legacy:!!p.legacy,note:p.note??"",voidReason:p.voidReason??"",attendanceStatus:p.attendanceStatus,otHalfHours:p.otHalfHours})),total:history?.total[0]?.count??0};
}
