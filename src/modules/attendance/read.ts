import "server-only";
import {Types,type PipelineStage} from "mongoose";
import {Attendance} from "./models";
import {Worker} from "../labor/models";
import {searchPattern} from "../masters/policy";
import {WorkerPayment,LabourPayment} from "../finance/models";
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
export type DayRecord={workerId:Types.ObjectId;siteId:Types.ObjectId;name:string;tradeKey:string;tradeFallback:boolean;revision:number;workerRevision:number;status:AttendanceStatus|null;otHalfHours:number;remark:string;dailyRatePaise:number;otRatePaise:number;wagePaise:number;savedUpad?:string};
const tradeKeyExpression=(prefix="")=>({$cond:[{$eq:[`$${prefix}tradeCode`,"custom"]},{$ifNull:[{$toString:`$${prefix}tradeId`},"unknown"]},{$ifNull:[`$${prefix}tradeCode`,"unknown"]}]});
export function unmarkedPipeline(org:Types.ObjectId,date:string,siteIds:Types.ObjectId[]):PipelineStage.UnionWithPipelineStage[]{
 return [
  {$match:{organizationId:org,active:true,joinedOn:{$lte:date},siteId:{$in:siteIds}}},
  {$lookup:{from:"attendance",let:{worker:"$_id"},pipeline:[{$match:{organizationId:org,date,$expr:{$eq:["$workerId","$$worker"]}}},{$project:{_id:1}},{$limit:1}],as:"marked"}},
  {$match:{marked:{$size:0}}},
  {$project:{_id:0,workerId:"$_id",siteId:1,name:1,tradeKey:tradeKeyExpression(),tradeFallback:{$literal:false},revision:{$literal:0},workerRevision:"$revision",status:{$literal:null},otHalfHours:{$literal:0},remark:{$literal:""},dailyRatePaise:1,otRatePaise:1,wagePaise:{$literal:0}}}
 ];
}
export function dayRosterFilter(trade:string,q:string):Record<string,unknown>{
 return {...(trade?{tradeKey:trade}:{}),...(q?{name:{$regex:searchPattern(q),$options:"i"}}:{})};
}
const markedProjection=(org:Types.ObjectId):PipelineStage[]=>[
 // Only the already authorized mark's worker is consulted, with an explicit tenant constraint.
 // For pre-snapshot marks the current trade is a visibly labelled fallback, not an invented history.
 {$lookup:{from:Worker.collection.name,let:{worker:"$workerId",snapshot:{$ifNull:["$tradeKeySnapshot",""]}},pipeline:[
  {$match:{organizationId:org,$expr:{$and:[{$eq:["$_id","$$worker"]},{$eq:["$$snapshot",""]}]}}},
  {$project:{_id:0,tradeKey:tradeKeyExpression()}}
 ],as:"legacyTrade"}},
 {$project:{_id:0,workerId:1,siteId:1,date:1,name:"$workerNameSnapshot",tradeKey:{$ifNull:["$tradeKeySnapshot",{$ifNull:[{$arrayElemAt:["$legacyTrade.tradeKey",0]},"unknown"]}]},tradeFallback:{$eq:[{$ifNull:["$tradeKeySnapshot",""]},""]},revision:1,workerRevision:"$workerRevisionSnapshot",status:1,otHalfHours:1,remark:1,dailyRatePaise:"$rateSnapshotPaise",otRatePaise:"$otRateSnapshotPaise",wagePaise:1}}
];
type GroupRow={_id:{trade:string;status:AttendanceStatus|null};count:number;wages:Types.Decimal128;upad?:Types.Decimal128};
export type DayGroup={tradeKey:string;total:number;counts:Record<AttendanceStatus,number>;unmarked:number;wage:string;upad?:string};
export async function dailyAttendance(ctx:TenantContext,date:string,site:string,page:number,size:number,trade="",q=""){
 const org=ctx.organization._id,showUpad=canListPayroll(ctx);
 const sites=await Site.find(attendanceSiteScope(ctx)).select("_id archived").lean();
 const selected=sites.filter(s=>!site||String(s._id)===site);
 const allowed=selected.map(s=>s._id);
 const active=selected.filter(s=>!s.archived).map(s=>s._id);
 // Stored marks are filtered by actual attendance site. A worker marked anywhere that day
 // is excluded from the blank roster, without exposing the hidden mark.
 const match={organizationId:org,date,siteId:{$in:allowed}};
 const paymentStages:PipelineStage[]=showUpad?[
  ...[WorkerPayment,LabourPayment].map((model,i):PipelineStage=>({$lookup:{from:model.collection.name,let:{worker:"$workerId"},pipeline:[
   {$match:{organizationId:org,date,status:"posted",type:"upad",$expr:{$eq:["$workerId","$$worker"]}}},
   {$group:{_id:null,total:{$sum:{$toDecimal:{$toLong:"$amountPaise"}}}}}
  ],as:"dailyUpad"+i}})),
  {$set:{savedUpad:{$toString:{$add:[{$ifNull:[{$arrayElemAt:["$dailyUpad0.total",0]},{$toDecimal:0}]},{$ifNull:[{$arrayElemAt:["$dailyUpad1.total",0]},{$toDecimal:0}]}]}}}},
  {$unset:["dailyUpad0","dailyUpad1"]}
 ]:[];
 const [result]=await Attendance.aggregate<{rows:DayRecord[];groups:GroupRow[]}>([
  {$match:match},...markedProjection(org),
  {$unionWith:{coll:Worker.collection.name,pipeline:unmarkedPipeline(org,date,active)}},
  ...(q?[{$match:dayRosterFilter("",q)}]:[]),...paymentStages,
  {$facet:{
   rows:[...(trade?[{$match:dayRosterFilter(trade,"")}]:[]),{$sort:{tradeKey:1,name:1,workerId:1}},{$skip:(page-1)*size},{$limit:size}],
   groups:[{$group:{_id:{trade:"$tradeKey",status:"$status"},count:{$sum:1},wages:{$sum:{$toDecimal:{$toLong:"$wagePaise"}}},...(showUpad?{upad:{$sum:{$toDecimal:"$savedUpad"}}}:{})}}],
  }},
 ]).allowDiskUse(true);
 const groups=new Map<string,DayGroup>();
 for(const row of result?.groups??[]){
  const key=row._id.trade??"unknown",g=groups.get(key)??{tradeKey:key,total:0,counts:{P:0,H:0,A:0},unmarked:0,wage:"0",...(showUpad?{upad:"0"}:{})};
  g.total+=row.count;if(row._id.status)g.counts[row._id.status]+=row.count;else g.unmarked+=row.count;
  g.wage=String(BigInt(g.wage)+BigInt(row.wages.toString()));
  if(showUpad)g.upad=String(BigInt(g.upad??"0")+BigInt(row.upad?.toString()??"0"));
  groups.set(key,g);
 }
 const counts={P:0,H:0,A:0};let wage=BigInt(0),upad=BigInt(0),total=0,unmarked=0;
 for(const g of groups.values()){
  if(trade&&g.tradeKey!==trade)continue;
  total+=g.total;unmarked+=g.unmarked;for(const status of ["P","H","A"] as const)counts[status]+=g.counts[status];
  wage+=BigInt(g.wage);if(showUpad)upad+=BigInt(g.upad??"0");
 }
 return {rows:result?.rows??[],total,counts,unmarked,wage:wage.toString(),upad:showUpad?upad.toString():undefined,groups:[...groups.values()].sort((a,b)=>a.tradeKey.localeCompare(b.tradeKey))};
}
export type ReportRow={workerId:string;name:string;date:string;siteId:string;status:AttendanceStatus;otHalfHours:number;rateSnapshotPaise:number;otRateSnapshotPaise:number;wagePaise:number;remark:string;tradeKey?:string;tradeFallback?:boolean};
export async function attendanceReport(ctx:TenantContext,mode:"day"|"month",date:string,site:string,trade="",includeTradeOptions=false){
 const scope=attendanceScope(ctx);
 const sites=await attendanceSites(ctx);
 if(!canViewAttendanceReport(ctx,site)||site&&!sites.some(s=>s.id===site))return {error:"no_access" as const,records:[],sites,tradeKeys:[]};
 const month=date.slice(0,7);
 const range=mode==="day"?date:{$gte:month+"-01",$lte:month+"-"+String(daysInMonth(month)).padStart(2,"0")};
 const base:PipelineStage[]=[{$match:{$and:[scope,{date:range},...(site?[{siteId:new Types.ObjectId(site)}]:[])]}},...markedProjection(ctx.organization._id)];
 const [docs,options]=await Promise.all([
  Attendance.aggregate<DayRecord&{date:string;status:AttendanceStatus}>([...base,...(trade?[{$match:dayRosterFilter(trade,"")}]:[]),{$sort:{date:1,workerId:1}},{$limit:maxReportRecords+1}]).allowDiskUse(true),
  includeTradeOptions?Attendance.aggregate<{_id:string}>([...base,{$group:{_id:"$tradeKey"}},{$sort:{_id:1}}]).allowDiskUse(true):[],
 ]);
 const tradeKeys=options.map(r=>r._id);
 if(docs.length>maxReportRecords||new Set(docs.map(r=>String(r.workerId))).size>maxReportWorkers)return {error:"attendance_report_limit" as const,records:[],sites,tradeKeys};
 const records=docs.map(r=>({workerId:String(r.workerId),name:r.name,date:r.date,siteId:String(r.siteId),status:r.status,otHalfHours:r.otHalfHours,rateSnapshotPaise:r.dailyRatePaise,otRateSnapshotPaise:r.otRatePaise,wagePaise:r.wagePaise,remark:r.remark,tradeKey:r.tradeKey,tradeFallback:r.tradeFallback}));
 return {error:null,records,sites,tradeKeys};
}

/** Posted advances for the selected day, across all sites, visible only to full-payroll readers. */
export async function dailyUpadTotals(ctx:TenantContext,date:string,workerIds:Types.ObjectId[]){
 if(!canListPayroll(ctx)||!workerIds.length)return new Map<string,string>();
 const match={organizationId:ctx.organization._id,date,workerId:{$in:workerIds},status:"posted",type:"upad"};
 const rows=await WorkerPayment.aggregate<{_id:Types.ObjectId;total:Types.Decimal128}>([
  {$match:match},{$unionWith:{coll:LabourPayment.collection.name,pipeline:[{$match:match}]}},
  {$group:{_id:"$workerId",total:{$sum:{$toDecimal:{$toLong:"$amountPaise"}}}}},
 ]);
 return new Map(rows.map(r=>[String(r._id),r.total.toString()]));
}
