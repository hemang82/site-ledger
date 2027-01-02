import {csvCell,decimalMoney,daysInMonth,monthValid,allowedAttendanceDate,attendanceTradeFilter,type AttendanceStatus} from "./policy";
import type {ReportRow} from "./read";
export function reportParams(params:{mode?:unknown;date?:unknown;month?:unknown;site?:unknown;trade?:unknown},today:string){
 const mode=params.mode==="day"?"day" as const:"month" as const;
 const month=typeof params.month==="string"&&monthValid(params.month)&&params.month<=today.slice(0,7)?params.month:typeof params.date==="string"&&allowedAttendanceDate(params.date,today)?params.date.slice(0,7):today.slice(0,7);
 const date=typeof params.date==="string"&&allowedAttendanceDate(params.date,today)?params.date:today;
 const trade=attendanceTradeFilter.safeParse(params.trade);
 return {mode,date,month,site:typeof params.site==="string"?params.site:"",trade:trade.success?trade.data:""};
}
export type MusterRow={id:string;name:string;days:Record<number,ReportRow>;P:number;H:number;A:number;otHalfHours:number;wage:bigint};
export function musterRows(records:ReportRow[]){
 const byWorker=new Map<string,MusterRow>();
 // Read service returns ascending dates; label with latest saved name in period.
 for(const r of records){
  const row=byWorker.get(r.workerId)??{id:r.workerId,name:r.name,days:{},P:0,H:0,A:0,otHalfHours:0,wage:BigInt(0)};
  row.name=r.name;row.days[Number(r.date.slice(8,10))]=r;row[r.status]++;row.otHalfHours+=r.otHalfHours;row.wage+=BigInt(r.wagePaise);byWorker.set(r.workerId,row);
 }
 return [...byWorker.values()].sort((a,b)=>a.name.localeCompare(b.name)||a.id.localeCompare(b.id));
}
export function reportTotals(records:ReportRow[]){
 const counts={P:0,H:0,A:0};let otHalfHours=0,wage=BigInt(0);
 for(const r of records){counts[r.status]++;otHalfHours+=r.otHalfHours;wage+=BigInt(r.wagePaise);}
 return {...counts,otHalfHours,wage};
}
export function markCell(status:AttendanceStatus,otHalfHours:number){return status+(otHalfHours?" / "+otHalfHours/2+"h":"");}
type CsvLabels={worker_name:string;attendance_date:string;attendance_actual_site:string;status_label:string;attendance_ot_hours:string;daily_wage:string;overtime_rate:string;attendance_day_wage:string;attendance_remark:string;attendance_present:string;attendance_half:string;attendance_absent:string;attendance_total_wage:string;trade?:string;attendance_trade_legacy_badge?:string};
export function attendanceCsv(records:ReportRow[],mode:"day"|"month",month:string,sites:Map<string,string>,t:CsvLabels,tradeNames?:Map<string,string>){
 const rows:(string|number)[][]=[];
 if(mode==="day"){
  rows.push([t.worker_name,t.attendance_date,...(tradeNames?[t.trade??"Work type"]:[]),t.attendance_actual_site,t.status_label,t.attendance_ot_hours,t.daily_wage,t.overtime_rate,t.attendance_day_wage,t.attendance_remark]);
  for(const r of records)rows.push([r.name,r.date,...(tradeNames?[(tradeNames.get(r.tradeKey??"unknown")??"")+(r.tradeFallback&&t.attendance_trade_legacy_badge?" · "+t.attendance_trade_legacy_badge:"")]:[]),sites.get(r.siteId)??"",r.status,r.otHalfHours/2,decimalMoney(r.rateSnapshotPaise),decimalMoney(r.otRateSnapshotPaise),decimalMoney(r.wagePaise),r.remark]);
 }else{
  const days=Array.from({length:daysInMonth(month)},(_,i)=>i+1);
  rows.push([t.worker_name,...days,t.attendance_present,t.attendance_half,t.attendance_absent,t.attendance_ot_hours,t.attendance_total_wage]);
  for(const r of musterRows(records))rows.push([r.name,...days.map(d=>r.days[d]?markCell(r.days[d].status,r.days[d].otHalfHours):""),r.P,r.H,r.A,r.otHalfHours/2,decimalMoney(r.wage)]);
 }
 return "\uFEFF"+rows.map(row=>row.map(csvCell).join(",")).join("\r\n")+"\r\n";
}
