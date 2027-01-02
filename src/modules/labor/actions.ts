"use server";
import {revalidatePath} from "next/cache";
import type {ClientSession,Types} from "mongoose";
import {connectDB} from "@/lib/db";
import {Audit} from "../auth/models";
import {requireTenant,hasPermission} from "../auth/session";
import {authorizeMaster,MasterError,type TenantContext} from "../masters/access";
import {Site} from "../masters/models";
import {nameKey} from "../masters/policy";
import {WorkerPayment,LabourPayment} from "../finance/models";
import {Attendance} from "../attendance/models";
import {Contractor,WorkerTrade,Worker} from "./models";
import {contractorInput,tradeInput,directoryStatusInput,workerInput,workerStatusInput} from "./policy";
import {enforceWorkerFeature} from "./access";

function refresh(){for(const p of ["/workspace","/workspace/workers","/workspace/contractors","/workspace/trades","/workspace/sites","/workspace/attendance","/workspace/payroll"])revalidatePath(p);}
function result(error:unknown){
 if(error instanceof MasterError)return error.message;
 if(typeof error==="object"&&error!==null&&"code" in error&&error.code===11000)return "master_duplicate";
 return "master_error";
}
function invalid(error:{issues:{path:PropertyKey[]}[]}){
 return ({phone:"invalid_mobile",joinedOn:"invalid_worker_joined",dailyRate:"invalid_daily_rate",otRate:"invalid_ot_rate",openingBalance:"invalid_opening_balance"} as Record<string,string>)[String(error.issues[0]?.path[0])]??"master_invalid";
}
async function audit(ctx:TenantContext,session:ClientSession,action:string,entityId:Types.ObjectId,details?:object){
 await Audit.create([{organizationId:ctx.organization._id,actorId:ctx.user._id,action,entityId,details}],{session});
}
export async function saveWorker(_:string,form:FormData):Promise<string>{
 const ctx=await requireTenant(),parsed=workerInput.safeParse(Object.fromEntries(form));
 if(!parsed.success)return invalid(parsed.error);
 const p=parsed.data,permission=p.recordId?"workers.update":"workers.create";
 if(String(ctx.organization._id)!==p.organizationId||!hasPermission(ctx,permission,p.siteId)||!hasPermission(ctx,"workers.view",p.siteId))return "no_access";
 try{
  const db=await connectDB();await db.connection.transaction(async session=>{
   const auth=await authorizeMaster(ctx,session,permission,p.siteId,"workers.view");
   await enforceWorkerFeature(p.organizationId,session);
   const existing=p.recordId?await Worker.findOne({_id:p.recordId,organizationId:p.organizationId,revision:p.revision}).session(session):null;
   if(p.recordId&&!existing||!p.recordId&&p.revision!==0)throw new MasterError("master_conflict");
   const all=auth.owner||auth.member.siteAccess==="all";
   if(existing&&!all&&!auth.member.assignedSiteIds.some(id=>String(id)===String(existing.siteId)))throw new MasterError("no_access");
   if(existing&&existing.creationKey!==p.creationKey)throw new MasterError("master_conflict");
   if(existing){
    const first=await Attendance.findOne({organizationId:p.organizationId,workerId:existing._id}).select("date").sort({date:1}).session(session).lean();
    const firstPayment=await WorkerPayment.findOne({organizationId:p.organizationId,workerId:existing._id}).select("date").sort({date:1}).session(session).lean();
    const firstIndependent=await LabourPayment.findOne({organizationId:p.organizationId,workerId:existing._id}).select("date").sort({date:1}).session(session).lean();
    if((first||firstPayment||firstIndependent)&&p.openingBalance!==existing.openingBalancePaise)throw new MasterError("worker_opening_locked");
    if(first&&p.joinedOn>first.date||firstPayment&&p.joinedOn>firstPayment.date||firstIndependent&&p.joinedOn>firstIndependent.date)throw new MasterError("worker_joined_after_attendance");
   }
   if(!p.recordId&&await Worker.exists({organizationId:p.organizationId,creationKey:p.creationKey}).session(session))throw new MasterError("worker_already_saved");
   const site=await Site.findOne({_id:p.siteId,organizationId:p.organizationId}).session(session);
   if(!site||site.archived&&(!existing||existing.active||String(existing.siteId)!==p.siteId))throw new MasterError("worker_site_unavailable");
   if(p.tradeId){
    const trade=await WorkerTrade.findOne({_id:p.tradeId,organizationId:p.organizationId}).session(session);
    if(!trade||trade.archived&&String(existing?.tradeId??"")!==p.tradeId)throw new MasterError("trade_unavailable");
   }
   // Scoped staff can retain a worker's contractor but cannot browse or change company-wide contractor assignments.
   if(!all&&p.contractorId!==String(existing?.contractorId??""))throw new MasterError("no_access");
   if(p.contractorId){
    const contractor=await Contractor.findOne({_id:p.contractorId,organizationId:p.organizationId}).session(session);
    if(!contractor||contractor.archived&&String(existing?.contractorId??"")!==p.contractorId)throw new MasterError("contractor_unavailable");
   }
   const values={name:p.name,phone:p.phone,siteId:p.siteId,tradeCode:p.tradeCode,tradeId:p.tradeId,contractorId:p.contractorId||null,dailyRatePaise:p.dailyRate,otRatePaise:p.otRatePaise,openingBalancePaise:p.openingBalance,joinedOn:p.joinedOn,notes:p.notes,updatedBy:ctx.user._id};
   const worker=existing??new Worker({...values,organizationId:p.organizationId,creationKey:p.creationKey,createdBy:ctx.user._id});
   worker.set({...values,revision:p.revision+1});await worker.save({session});
   await audit(ctx,session,existing?"worker.update":"worker.create",worker._id,{revision:worker.revision,siteId:p.siteId});
  });
 }catch(error){if(error instanceof MasterError&&error.message==="worker_already_saved")refresh();return result(error);}
 refresh();return "worker_saved";
}
export async function setWorkerActive(_:string,form:FormData):Promise<string>{
 const ctx=await requireTenant(),parsed=workerStatusInput.safeParse(Object.fromEntries(form));
 if(!parsed.success)return invalid(parsed.error);
 const p=parsed.data;
 if(String(ctx.organization._id)!==p.organizationId||!hasPermission(ctx,"workers.update",p.siteId)||!hasPermission(ctx,"workers.view",p.siteId))return "no_access";
 try{
  const db=await connectDB();await db.connection.transaction(async session=>{
   await authorizeMaster(ctx,session,"workers.update",p.siteId,"workers.view");
   const worker=await Worker.findOne({_id:p.recordId,organizationId:p.organizationId,siteId:p.siteId,revision:p.revision,active:!p.active}).session(session);
   if(!worker)throw new MasterError("master_conflict");
   if(p.active){
    await enforceWorkerFeature(p.organizationId,session);
    if(!await Site.exists({_id:p.siteId,organizationId:p.organizationId,archived:false}).session(session))throw new MasterError("worker_site_unavailable");
    if(worker.tradeId&&!await WorkerTrade.exists({_id:worker.tradeId,organizationId:p.organizationId}).session(session))throw new MasterError("trade_unavailable");
    if(worker.contractorId&&!await Contractor.exists({_id:worker.contractorId,organizationId:p.organizationId}).session(session))throw new MasterError("contractor_unavailable");
   }
   worker.active=p.active;worker.revision++;worker.updatedBy=ctx.user._id;await worker.save({session});
   await audit(ctx,session,p.active?"worker.activate":"worker.deactivate",worker._id,{revision:worker.revision});
  });
 }catch(error){return result(error);}
 refresh();return "worker_saved";
}
type Directory="trade"|"contractor";
async function saveDirectory(kind:Directory,form:FormData){
 const ctx=await requireTenant();
 const parsed=(kind==="trade"?tradeInput:contractorInput).safeParse(Object.fromEntries(form));
 if(!parsed.success)return invalid(parsed.error);
 const p=parsed.data,permission=p.recordId?"workers.update":"workers.create";
 if(String(ctx.organization._id)!==p.organizationId||!hasPermission(ctx,permission)||!hasPermission(ctx,"workers.view"))return "no_access";
 try{
  const db=await connectDB();await db.connection.transaction(async session=>{
   await authorizeMaster(ctx,session,permission,undefined,"workers.view");
   await enforceWorkerFeature(p.organizationId,session);
   const common={name:p.name,nameKey:nameKey(p.name),updatedBy:ctx.user._id,revision:p.revision+1};
   const query={_id:p.recordId,organizationId:p.organizationId,archived:false,revision:p.revision};
   const record=p.recordId?(kind==="trade"?await WorkerTrade.findOne(query).session(session):await Contractor.findOne(query).session(session)):null;
   if(p.recordId&&!record||!p.recordId&&p.revision!==0)throw new MasterError("master_conflict");
   const contractor=kind==="contractor"?contractorInput.parse(Object.fromEntries(form)):null;
   const values={...common,...(contractor?{phone:contractor.phone,contactPerson:contractor.contactPerson,notes:contractor.notes}:{})};
   const item=record??(kind==="trade"?new WorkerTrade({...values,organizationId:p.organizationId,createdBy:ctx.user._id}):new Contractor({...values,organizationId:p.organizationId,createdBy:ctx.user._id}));
   item.set(values);await item.save({session});
   await audit(ctx,session,kind+"."+(record?"update":"create"),item._id,{revision:item.revision});
  });
 }catch(error){return result(error);}
 refresh();return kind+"_saved";
}
async function archiveDirectory(kind:Directory,form:FormData){
 const ctx=await requireTenant(),parsed=directoryStatusInput.safeParse(Object.fromEntries(form));
 if(!parsed.success)return invalid(parsed.error);
 const p=parsed.data;
 if(String(ctx.organization._id)!==p.organizationId||!hasPermission(ctx,"workers.update")||!hasPermission(ctx,"workers.view"))return "no_access";
 try{
  const db=await connectDB();await db.connection.transaction(async session=>{
   await authorizeMaster(ctx,session,"workers.update",undefined,"workers.view");
   if(!p.archived)await enforceWorkerFeature(p.organizationId,session);
   const query={_id:p.recordId,organizationId:p.organizationId,revision:p.revision,archived:!p.archived};
   const item=kind==="trade"?await WorkerTrade.findOne(query).session(session):await Contractor.findOne(query).session(session);
   if(!item)throw new MasterError("master_conflict");
   item.archived=p.archived;item.revision++;item.updatedBy=ctx.user._id;await item.save({session});
   await audit(ctx,session,kind+"."+(p.archived?"archive":"restore"),item._id,{revision:item.revision});
  });
 }catch(error){return result(error);}
 refresh();return kind+"_saved";
}
export async function saveTrade(_:string,form:FormData){return saveDirectory("trade",form);}
export async function saveContractor(_:string,form:FormData){return saveDirectory("contractor",form);}
export async function setTradeArchived(_:string,form:FormData){return archiveDirectory("trade",form);}
export async function setContractorArchived(_:string,form:FormData){return archiveDirectory("contractor",form);}
