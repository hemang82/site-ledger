import "server-only";
import type {PipelineStage,Types} from "mongoose";
import {Attendance} from "./models";
import {Worker} from "../labor/models";
import {WorkerPayment} from "../finance/models";
import {canListPayroll} from "../finance/access";
import {Site} from "../masters/models";
import {attendanceSiteScope,attendanceScope,canViewAttendanceReport} from "./access";
import type {TenantContext} from "../masters/access";
import {maxReportRecords,maxReportWorkers,daysInMonth,type AttendanceStatus} from "./policy";

export type SiteOption={id:string;name:string;archived:boolean};
export async function attendanceSites(ctx:TenantContext):Promise<SiteOption[]>{
 const sites=await Site.find(attendanceSiteScope(ctx)).select("name archived").sort({name:1,_id:1}).lean();
 return sites.map(s=>({id:String(s._id),name:s.name,archived:s.archived}));
}
export type DayRecord={workerId:Types.ObjectId;siteId:Types.ObjectId;name:string;revision:number;workerRevision:number;status:AttendanceStatus|null;otHalfHours:number;remark:string;dailyRatePaise:number;otRatePaise:number;wagePaise:number};
export function unmarkedPipeline(org:Types.ObjectId,date:string,siteIds:Types.ObjectId[]):PipelineStage.UnionWithPipelineStage[]{
 return [
  {$match:{organizationId:org,active:true,joinedOn:{$lte:date},siteId:{$in:siteIds}}},
  {$lookup:{from:"attendance",let:{worker:"$_id"},pipeline:[{$match:{organizationId:org,date,$expr:{$eq:["$workerId","$$worker"]}}},{$project:{_id:1}},{$limit:1}],as:"marked"}},
  {$match:{marked:{$size:0}}},
  {$project:{_id:0,workerId:"$_id",siteId:1,name:1,revision:{$literal:0},workerRevision:"$revision",status:{$literal:null},otHalfHours:{$literal:0},remark:{$literal:""},dailyRatePaise:1,otRatePaise:1,wagePaise:{$literal:0}}}
 ];
}
const markedProjection={$project:{_id:0,workerId:1,siteId:1,name:"$workerNameSnapshot",revision:1,workerRevision:"$workerRevisionSnapshot",status:1,otHalfHours:1,remark:1,dailyRatePaise:"$rateSnapshotPaise",otRatePaise:"$otRateSnapshotPaise",wagePaise:1}} satisfies PipelineStage;
export async function dailyAttendance(ctx:TenantContext,date:string,site:string,page:number,size:number){
 const sites=await Site.find(attendanceSiteScope(ctx)).select("_id archived").lean();
 const selected=sites.filter(s=>!site||String(s._id)===site);
 const allowed=selected.map(s=>s._id);
 const active=selected.filter(s=>!s.archived).map(s=>s._id);
 // All stored marks are filtered by the actual attendance site, independent of today's worker assignment.
 // A worker marked anywhere on that day is excluded from the blank roster, without exposing the hidden mark.
 const match={organizationId:ctx.organization._id,date,siteId:{$in:allowed}};
 const [result]=await Attendance.aggregate<{rows:DayRecord[];total:{count:number}[];summary:{_id:AttendanceStatus;count:number;wages:Types.Decimal128}[]}>([
  {$match:match},markedProjection,
  {$unionWith:{coll:Worker.collection.name,pipeline:unmarkedPipeline(ctx.organization._id,date,active)}},
  {$facet:{
   rows:[{$sort:{name:1,workerId:1}},{$skip:(page-1)*size},{$limit:size}],
   total:[{$count:"count"}],
   summary:[{$match:{status:{$ne:null}}},{$group:{_id:"$status",count:{$sum:1},wages:{$sum:{$toDecimal:{$toLong:"$wagePaise"}}}}}],
  }},
 ]).allowDiskUse(true);
 const counts={P:0,H:0,A:0};let wage=BigInt(0);
 for(const row of result?.summary??[]){counts[row._id]=row.count;wage+=BigInt(row.wages.toString());}
 return {rows:result?.rows??[],total:result?.total[0]?.count??0,counts,wage:wage.toString()};
}
export type ReportRow={workerId:string;name:string;date:string;siteId:string;status:AttendanceStatus;otHalfHours:number;rateSnapshotPaise:number;otRateSnapshotPaise:number;wagePaise:number;remark:string};
export async function attendanceReport(ctx:TenantContext,mode:"day"|"month",date:string,site:string){
 const scope=attendanceScope(ctx);
 const sites=await attendanceSites(ctx);
 if(!canViewAttendanceReport(ctx,site)||site&&!sites.some(s=>s.id===site))return {error:"no_access" as const,records:[],sites};
 const month=date.slice(0,7);
 const range=mode==="day"?date:{$gte:month+"-01",$lte:month+"-"+String(daysInMonth(month)).padStart(2,"0")};
 const docs=await Attendance.find({$and:[scope,{date:range},...(site?[{siteId:site}]:[])]}).sort({date:1,workerId:1}).limit(maxReportRecords+1).lean();
 if(docs.length>maxReportRecords||new Set(docs.map(r=>String(r.workerId))).size>maxReportWorkers)return {error:"attendance_report_limit" as const,records:[],sites};
 const records=docs.map(r=>({workerId:String(r.workerId),name:r.workerNameSnapshot,date:r.date,siteId:String(r.siteId),status:r.status,otHalfHours:r.otHalfHours,rateSnapshotPaise:r.rateSnapshotPaise,otRateSnapshotPaise:r.otRateSnapshotPaise,wagePaise:r.wagePaise,remark:r.remark}));
 return {error:null,records,sites};
}

/** Posted advances for the selected day, across all sites, visible only to full-payroll readers. */
export async function dailyUpadTotals(ctx:TenantContext,date:string,workerIds:Types.ObjectId[]){
 if(!canListPayroll(ctx)||!workerIds.length)return new Map<string,string>();
 const rows=await WorkerPayment.aggregate<{_id:Types.ObjectId;total:Types.Decimal128}>([
  {$match:{organizationId:ctx.organization._id,date,workerId:{$in:workerIds},status:"posted",type:"upad"}},
  {$group:{_id:"$workerId",total:{$sum:{$toDecimal:{$toLong:"$amountPaise"}}}}},
 ]);
 return new Map(rows.map(r=>[String(r._id),r.total.toString()]));
}
