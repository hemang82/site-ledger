import "server-only";
import {Types,type ClientSession} from "mongoose";
import {LabourPayment,WorkerPayment} from "./models";
import {Worker} from "../labor/models";
import {Attendance} from "../attendance/models";
import {Site} from "../masters/models";
import {MasterError,type TenantContext} from "../masters/access";
import {actorPermission,enforceFinanceFeature,type FinanceActor} from "./access";
import {audit} from "./entry-write";

export async function labourDue(org:Types.ObjectId,workerId:Types.ObjectId,cutoff:string,opening:number,session:ClientSession){
 const match={organizationId:org,workerId,date:{$lte:cutoff}};
 const [earned]=await Attendance.aggregate<{total:Types.Decimal128}>([{$match:match},{$group:{_id:null,total:{$sum:{$toDecimal:{$toLong:"$wagePaise"}}}}}]).session(session);
 const paymentMatch={...match,status:"posted"};
 const pipeline=[{$match:paymentMatch},{$group:{_id:null,total:{$sum:{$toDecimal:{$toLong:"$amountPaise"}}}}}];
 const [legacy]=await WorkerPayment.aggregate<{total:Types.Decimal128}>(pipeline).session(session);
 const [paid]=await LabourPayment.aggregate<{total:Types.Decimal128}>(pipeline).session(session);
 return BigInt(opening)+BigInt(earned?.total.toString()??"0")-BigInt(legacy?.total.toString()??"0")-BigInt(paid?.total.toString()??"0");
}
type Payment={organizationId:string;workerId:string;siteId:string;date:string;amount:number;creationKey:string;type:"upad"|"paghar";note:string;expectedDue?:string};
/** Requires a transaction and the fresh organization write lock. Never accesses a finance account. */
export async function writeLabourPayment(ctx:TenantContext,auth:FinanceActor,p:Payment,session:ClientSession){
 if(String(auth.org._id)!==p.organizationId||String(ctx.organization._id)!==p.organizationId||!actorPermission(auth,"payroll.view")||!actorPermission(auth,"payroll.post"))throw new MasterError("no_access");
 await enforceFinanceFeature(p.organizationId,session,true);
 const w=await Worker.findOne({_id:p.workerId,organizationId:p.organizationId,joinedOn:{$lte:p.date}}).session(session);
 if(!w||!await Site.exists({_id:p.siteId,organizationId:p.organizationId}).session(session))throw new MasterError("finance_worker_unavailable");
 if(await LabourPayment.exists({organizationId:p.organizationId,creationKey:p.creationKey}).session(session))throw new MasterError("finance_already_saved");
 if(p.type==="paghar"){
  const newer={organizationId:p.organizationId,workerId:w._id,date:{$gt:p.date},status:"posted" as const};
  if(await LabourPayment.exists(newer).session(session)||await WorkerPayment.exists(newer).session(session))throw new MasterError("labour_later_payment");
  const due=await labourDue(auth.org._id,w._id,p.date,w.openingBalancePaise,session);
  if(p.expectedDue!==String(due)||due<=BigInt(0)||BigInt(p.amount)>due)throw new MasterError("labour_due_changed");
 }
 const [payment]=await LabourPayment.create([{organizationId:p.organizationId,workerId:w._id,siteId:p.siteId,date:p.date,amountPaise:p.amount,creationKey:p.creationKey,type:p.type,note:p.note,createdBy:ctx.user._id,updatedBy:ctx.user._id}],{session});
 await audit(ctx,session,"labour.payment.create",payment._id,{workerId:p.workerId,date:p.date,amountPaise:p.amount,type:p.type,expectedDue:p.expectedDue??null});
}
