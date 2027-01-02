import {z} from "zod";
import {objectIdSchema} from "../auth/validation";
import {cleanText,dateOnlySchema} from "../masters/policy";
import {paiseSchema} from "../billing/policy";
import {maxRatePaise,tradeChoice} from "../labor/policy";

export const attendanceStatuses=["P","H","A"] as const;
export type AttendanceStatus=typeof attendanceStatuses[number];
export const maxOtHalfHours=32;
export const maxDayWagePaise=17*maxRatePaise;
export const maxBatch=50;
export const maxBulk=500;
export const maxReportRecords=15000;
export const maxReportWorkers=1000;
const id=objectIdSchema.transform(s=>s.toLowerCase());
const revision=z.number().int().min(0).max(999999999);
export const attendanceRowSchema=z.object({
 workerId:id,siteId:id,revision,workerRevision:revision,
 status:z.enum(attendanceStatuses),otHalfHours:z.number().int().min(0).max(maxOtHalfHours),remark:cleanText(300),
});
export const attendanceBatchSchema=z.object({organizationId:id,date:dateOnlySchema,rows:z.array(attendanceRowSchema).min(1).max(maxBatch)}).refine(x=>new Set(x.rows.map(r=>r.workerId)).size===x.rows.length,"Duplicate worker");
// One optional new manual advance per worker per submission. Existing advances are never overwritten.
const upadRowSchema=z.object({
 workerId:id,siteId:id,attendanceRevision:revision,accountId:id,creationKey:z.uuidv4().transform(v=>v.toLowerCase()),amount:paiseSchema,
});
export const attendanceDaySchema=z.object({organizationId:id,date:dateOnlySchema,rows:z.array(attendanceRowSchema).max(maxBatch),upads:z.array(upadRowSchema).max(maxBatch).default([])}).superRefine((v,ctx)=>{
 const bad=()=>ctx.addIssue({code:"custom",path:["upads"],message:"Invalid or duplicate attendance/payment rows"});
 if(!v.rows.length&&!v.upads.length||new Set(v.rows.map(r=>r.workerId)).size!==v.rows.length||new Set(v.upads.map(r=>r.workerId)).size!==v.upads.length||new Set(v.upads.map(r=>r.creationKey)).size!==v.upads.length||new Set([...v.rows,...v.upads].map(r=>r.workerId)).size>maxBatch)bad();
 for(const u of v.upads){
  const row=v.rows.find(r=>r.workerId===u.workerId);
  if(row?(row.siteId!==u.siteId||row.revision!==u.attendanceRevision):!u.attendanceRevision)bad();
 }
});
export function upadAmountState(raw:string){
 const value=raw.trim();
 if(!value||/^0{1,12}(?:\.0{1,2})?$/.test(value))return {kind:"empty" as const,paise:0};
 const parsed=paiseSchema.safeParse(value);
 return parsed.success?{kind:"valid" as const,paise:parsed.data}:{kind:"invalid" as const,paise:0};
}
export const attendanceTradeFilter=z.union([z.literal(""),z.literal("unknown"),tradeChoice]).default("");
export const attendanceQuery=cleanText(120).default("");
export const attendanceBulkSchema=z.object({organizationId:id,date:dateOnlySchema,siteId:z.union([z.literal(""),id]),kind:z.enum(["present","copy"]),trade:attendanceTradeFilter,q:attendanceQuery});
export function wagePaise(status:AttendanceStatus,dailyPaise:number,otPaise:number,otHalfHours:number){
 // All inputs are integers; round the combined daily amount once, half-up to a paise.
 const baseMultiplier=status==="P"?2:status==="H"?1:0;
 return Math.floor((baseMultiplier*dailyPaise+otHalfHours*otPaise+1)/2);
}
export function parseOt(value:string):number|null{
 if(!/^(?:[0-9]|1[0-6])(?:\.(?:0|5|00|50))?$/.test(value))return null;
 const half=Number(value)*2;
 return Number.isInteger(half)&&half>=0&&half<=maxOtHalfHours?half:null;
}
export function shiftDate(date:string,delta:number){
 const d=new Date(date+"T00:00:00Z");d.setUTCDate(d.getUTCDate()+delta);return d.toISOString().slice(0,10);
}
export function allowedAttendanceDate(date:string,today:string){
 return dateOnlySchema.safeParse(date).success&&date<=today;
}
export function daysInMonth(month:string){
 return new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5,7)),0)).getUTCDate();
}
export function monthValid(month:string){
 return /^\d{4}-(0[1-9]|1[0-2])$/.test(month)&&dateOnlySchema.safeParse(month+"-01").success;
}
export function attendanceFeatureAllowed(plan:{features:string[]}|null){return !plan||plan.features.includes("attendance");}
// Whole-INR grouping with BigInt: aggregates need not fit Number's safe integer range.
export function exactMoney(paise:string|bigint|number){
 const p=BigInt(paise),neg=p<BigInt(0),v=neg?-p:p;
 return (neg?"−":"")+"₹"+new Intl.NumberFormat("en-IN").format(v/BigInt(100))+"."+String(v%BigInt(100)).padStart(2,"0");
}
export function decimalMoney(paise:bigint|number){
 const p=BigInt(paise),v=p<BigInt(0)?-p:p;
 return (p<BigInt(0)?"-":"")+String(v/BigInt(100))+"."+String(v%BigInt(100)).padStart(2,"0");
}
export function csvCell(value:string|number){
 let text=String(value);
 // Spreadsheet formulas and control-prefix injection from user-entered values.
 if(typeof value==="string"&&/^[\s\uFEFF]*[=+\-@\t\r\n]/u.test(text))text="'"+text;
 return '"'+text.replace(/"/g,'""')+'"';
}
