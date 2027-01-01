"use server";
import {revalidatePath} from "next/cache";
import {Types,type ClientSession} from "mongoose";
import {connectDB} from "@/lib/db";
import {Audit} from "../auth/models";
import {requireTenant,hasPermission} from "../auth/session";
import {authorizeMaster,MasterError,type TenantContext} from "../masters/access";
import {Site} from "../masters/models";
import {Worker} from "../labor/models";
import {indiaToday} from "../billing/read";
import {Attendance} from "./models";
import {attendanceBatchSchema,attendanceBulkSchema,allowedAttendanceDate,shiftDate,wagePaise,maxBulk,type AttendanceStatus} from "./policy";
import {actorCan,attendanceAnchor,enforceAttendanceFeature} from "./access";
import {unmarkedPipeline,type DayRecord} from "./read";

function refresh(){for(const path of ["/workspace","/workspace/attendance","/workspace/attendance/report","/workspace/workers","/workspace/payroll"])revalidatePath(path);}
function errorCode(error:unknown){
 if(error instanceof MasterError)return error.message;
 if(typeof error==="object"&&error!==null&&"code" in error&&error.code===11000)return "attendance_conflict";
 return "attendance_error";
}
async function audit(ctx:TenantContext,session:ClientSession,action:string,id:Types.ObjectId,details:object){
 await Audit.create([{organizationId:ctx.organization._id,actorId:ctx.user._id,action,entityId:id,details}],{session});
}
export async function saveAttendance(_:string,form:FormData):Promise<string>{
 const ctx=await requireTenant(),raw=form.get("rows");
 if(typeof raw!=="string"||raw.length>100000)return "attendance_invalid";
 let rows:unknown;try{rows=JSON.parse(raw);}catch{return "attendance_invalid";}
 const parsed=attendanceBatchSchema.safeParse({organizationId:form.get("organizationId"),date:form.get("date"),rows});
 if(!parsed.success)return "attendance_invalid";
 const p=parsed.data;if(!allowedAttendanceDate(p.date,indiaToday()))return "attendance_invalid_date";
 if(String(ctx.organization._id)!==p.organizationId)return "no_access";
 const first=p.rows[0],firstPermission=first.revision?"attendance.update":"attendance.create";
 if(!hasPermission(ctx,firstPermission,first.siteId)||!hasPermission(ctx,"attendance.view",first.siteId))return "no_access";
 try{
  const db=await connectDB();
  await db.connection.transaction(async session=>{
   const auth=await authorizeMaster(ctx,session,firstPermission,first.siteId,"attendance.view");
   await enforceAttendanceFeature(p.organizationId,session);
   // The company lock serializes attendance writes with worker/site/role changes.
   for(const r of p.rows){
    const permission=r.revision?"attendance.update":"attendance.create";
    if(!actorCan(auth,permission,r.siteId))throw new MasterError("no_access");
    const existing=await Attendance.findOne({organizationId:p.organizationId,date:p.date,workerId:r.workerId}).session(session);
    if(existing){
     // Check actual old site even if caller supplied a different target.
     if(!actorCan(auth,permission,String(existing.siteId)))throw new MasterError("no_access");
     if(!r.revision||r.revision!==existing.revision)throw new MasterError("attendance_conflict");
     const moving=String(existing.siteId)!==r.siteId;
     if(!await Site.exists({_id:r.siteId,organizationId:p.organizationId,...(moving?{archived:false}:{})}).session(session))throw new MasterError("attendance_site_unavailable");
     const before={siteId:String(existing.siteId),status:existing.status,otHalfHours:existing.otHalfHours,revision:existing.revision};
     existing.set({siteId:r.siteId,status:r.status,otHalfHours:r.otHalfHours,remark:r.remark,wagePaise:wagePaise(r.status,existing.rateSnapshotPaise,existing.otRateSnapshotPaise,r.otHalfHours),revision:r.revision+1,updatedBy:ctx.user._id});
     await existing.save({session});
     await audit(ctx,session,"attendance.update",existing._id,{date:p.date,workerId:r.workerId,before,after:{siteId:r.siteId,status:r.status,otHalfHours:r.otHalfHours,revision:existing.revision}});
    }else{
     if(r.revision)throw new MasterError("attendance_conflict");
     const worker=await Worker.findOne({_id:r.workerId,organizationId:p.organizationId,active:true,joinedOn:{$lte:p.date}}).session(session);
     if(!worker)throw new MasterError("attendance_worker_unavailable");
     if(!actorCan(auth,"attendance.create",String(worker.siteId)))throw new MasterError("no_access");
     if(worker.revision!==r.workerRevision)throw new MasterError("attendance_conflict");
     if(!await Site.exists({_id:r.siteId,organizationId:p.organizationId,archived:false}).session(session)||!await Site.exists({_id:worker.siteId,organizationId:p.organizationId,archived:false}).session(session))throw new MasterError("attendance_site_unavailable");
     const [record]=await Attendance.create([{organizationId:p.organizationId,workerId:worker._id,date:p.date,siteId:r.siteId,workerNameSnapshot:worker.name,workerRevisionSnapshot:worker.revision,rateSnapshotPaise:worker.dailyRatePaise,otRateSnapshotPaise:worker.otRatePaise,status:r.status,otHalfHours:r.otHalfHours,remark:r.remark,wagePaise:wagePaise(r.status,worker.dailyRatePaise,worker.otRatePaise,r.otHalfHours),createdBy:ctx.user._id,updatedBy:ctx.user._id}],{session});
     await audit(ctx,session,"attendance.create",record._id,{date:p.date,workerId:r.workerId,siteId:r.siteId,status:r.status,otHalfHours:r.otHalfHours});
    }
   }
  });
 }catch(error){return errorCode(error);}
 refresh();return "attendance_saved";
}
export async function bulkAttendance(_:string,form:FormData):Promise<string>{
 const ctx=await requireTenant(),parsed=attendanceBulkSchema.safeParse(Object.fromEntries(form));
 if(!parsed.success)return "attendance_invalid";
 const p=parsed.data;if(!allowedAttendanceDate(p.date,indiaToday()))return "attendance_invalid_date";
 const anchor=attendanceAnchor(ctx,p.siteId);
 if(String(ctx.organization._id)!==p.organizationId||!hasPermission(ctx,"attendance.create",anchor)||!hasPermission(ctx,"attendance.view",anchor))return "no_access";
 let inserted=0;
 try{
  const db=await connectDB();await db.connection.transaction(async session=>{
   inserted=0;
   const auth=await authorizeMaster(ctx,session,"attendance.create",anchor,"attendance.view");
   await enforceAttendanceFeature(p.organizationId,session);
   const siteDocs=await Site.find({organizationId:p.organizationId,archived:false,...(p.siteId?{_id:p.siteId}:auth.owner||auth.member.siteAccess==="all"?{}:{_id:{$in:auth.member.assignedSiteIds}})}).select("_id").session(session).lean();
   const ids=siteDocs.filter(s=>actorCan(auth,"attendance.create",String(s._id))).map(s=>s._id);
   if(p.siteId&&!ids.length)throw new MasterError("attendance_site_unavailable");
   const prior=shiftDate(p.date,-1);
   const candidates=await Worker.aggregate<DayRecord&{previous?:{status:AttendanceStatus;otHalfHours:number}}>([
    ...unmarkedPipeline(new Types.ObjectId(p.organizationId),p.date,ids),
    ...(p.kind==="copy"?[
     {$lookup:{from:"attendance",let:{worker:"$workerId",site:"$siteId"},pipeline:[{$match:{organizationId:new Types.ObjectId(p.organizationId),date:prior,$expr:{$and:[{$eq:["$workerId","$$worker"]},{$eq:["$siteId","$$site"]}]}}},{$project:{_id:0,status:1,otHalfHours:1}}],as:"previous"}},
     {$unwind:"$previous"},
    ]:[]),
    {$limit:maxBulk+1},
   ]).session(session);
   if(candidates.length>maxBulk)throw new MasterError("attendance_bulk_limit");
   if(!candidates.length)return;
   const records=candidates.map(w=>{
    const status=w.previous?.status??"P",otHalfHours=w.previous?.otHalfHours??0;
    return {organizationId:p.organizationId,workerId:w.workerId,date:p.date,siteId:w.siteId,workerNameSnapshot:w.name,workerRevisionSnapshot:w.workerRevision,rateSnapshotPaise:w.dailyRatePaise,otRateSnapshotPaise:w.otRatePaise,status,otHalfHours,remark:"",wagePaise:wagePaise(status,w.dailyRatePaise,w.otRatePaise,otHalfHours),createdBy:ctx.user._id,updatedBy:ctx.user._id};
   });
   const saved=await Attendance.insertMany(records,{session,ordered:true});
   await Audit.insertMany(saved.map(r=>({organizationId:ctx.organization._id,actorId:ctx.user._id,action:"attendance."+p.kind,entityId:r._id,details:{date:p.date,workerId:String(r.workerId),siteId:String(r.siteId),status:r.status,otHalfHours:r.otHalfHours}})),{session,ordered:true});
   inserted=saved.length;
  });
 }catch(error){return errorCode(error);}
 refresh();return inserted?"attendance_saved":"attendance_nothing_to_mark";
}
