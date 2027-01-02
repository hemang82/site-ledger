import Link from "next/link";
import {redirect} from "next/navigation";
import {requireTenant} from "@/modules/auth/session";
import {getMessages} from "@/lib/i18n";
import {WorkerTrade} from "@/modules/labor/models";
import {standardTrades} from "@/modules/labor/policy";
import {indiaToday} from "@/modules/billing/read";
import {canViewAttendanceReport,canExportAttendanceReport} from "@/modules/attendance/access";
import {attendanceReport} from "@/modules/attendance/read";
import {reportParams,musterRows,reportTotals,markCell} from "@/modules/attendance/report";
import {exactMoney,daysInMonth} from "@/modules/attendance/policy";
import {AttendancePrint} from "@/components/attendance-print";
export default async function ReportPage({searchParams}:{searchParams:Promise<{mode?:string;date?:string;month?:string;site?:string;trade?:string}>}){
 const [ctx,t,params]=await Promise.all([requireTenant(),getMessages(),searchParams]);
 const today=indiaToday(),p=reportParams(params,today);
 if(!canViewAttendanceReport(ctx,p.site))redirect("/no-access");
 const period=p.mode==="day"?p.date:p.month;
 const data=await attendanceReport(ctx,p.mode,p.mode==="day"?p.date:p.month+"-01",p.site,p.trade,true);
 if(data.error==="no_access")redirect("/no-access");
 const keys=[...new Set([...data.tradeKeys,...(p.trade?[p.trade]:[])])];
 const custom=await WorkerTrade.find({organizationId:ctx.organization._id,_id:{$in:data.tradeKeys.filter(k=>/^[a-f0-9]{24}$/i.test(k))}}).select("name").lean();
 const tradeName=(key:string)=>standardTrades.some(x=>x===key)?t[`trade_${key as typeof standardTrades[number]}`]:custom.find(c=>String(c._id)===key)?.name??t.attendance_trade_unknown;
 const sites=new Map(data.sites.map(s=>[s.id,s.name]));
 const totals=reportTotals(data.records),days=Array.from({length:daysInMonth(p.month)},(_,i)=>i+1);
 const query=new URLSearchParams(p);
 return <div className="grid gap-5 attendance-print"><div className="page-heading no-print"><div><h1>{t.attendance_report}</h1><p className="muted">{t.attendance_report_note}</p></div><Link className="button secondary" href={"/workspace/attendance?"+new URLSearchParams({date:p.date,site:p.site,trade:p.trade})}>{t.attendance_back}</Link></div>
 <section className="panel grid gap-3 no-print"><div className="flex flex-wrap gap-2"><Link className={"button "+(p.mode==="day"?"":"secondary")} href={"/workspace/attendance/report?"+new URLSearchParams({...p,mode:"day"})}>{t.attendance_daily}</Link><Link className={"button "+(p.mode==="month"?"":"secondary")} href={"/workspace/attendance/report?"+new URLSearchParams({...p,mode:"month"})}>{t.attendance_monthly}</Link></div>
 <form action="/workspace/attendance/report" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[1fr_1fr_1fr_auto] sm:items-end"><input type="hidden" name="mode" value={p.mode}/>{p.mode==="day"?<label>{t.attendance_date}<input name="date" type="date" defaultValue={p.date} max={today} min="1900-01-01" required/></label>:<label>{t.attendance_month}<input name="month" type="month" defaultValue={p.month} max={today.slice(0,7)} min="1900-01" required/></label>}<label>{t.default_site}<select name="site" defaultValue={p.site}><option value="">{t.all_site_scope}</option>{data.sites.map(s=><option key={s.id} value={s.id}>{s.name}{s.archived?" ("+t.archived+")":""}</option>)}</select></label><label>{t.trade}<select name="trade" defaultValue={p.trade}><option value="">{t.all_trades}</option>{keys.map(k=><option value={k} key={k}>{tradeName(k)}</option>)}</select></label><button className="button">{t.attendance_review}</button></form>
 {!data.error&&canExportAttendanceReport(ctx,p.site)&&<div className="flex gap-2 flex-wrap"><a className="button secondary" href={"/api/attendance/export?"+query}>{t.attendance_export_csv}</a><AttendancePrint label={t.attendance_print_pdf}/></div>}</section>
 <section className="panel grid gap-3"><div className="grid gap-1"><h2>{ctx.organization.name} — {p.mode==="day"?t.attendance_daily:t.attendance_monthly}</h2><p>{period} · {p.site?sites.get(p.site):t.all_site_scope} · {p.trade?tradeName(p.trade):t.all_trades}</p>{data.records.some(r=>r.tradeFallback)&&<p className="muted text-xs">{t.attendance_trade_legacy_note}</p>}<p className="muted text-xs">P = {t.attendance_present} · H = {t.attendance_half} · A = {t.attendance_absent} · OT = {t.attendance_ot_hours}</p></div>
 {data.error?<p className="status" data-tone="warning">{t[data.error]}</p>:<><div className="flex flex-wrap gap-x-5 gap-y-2 text-sm"><span>{t.attendance_present}: <strong>{totals.P}</strong></span><span>{t.attendance_half}: <strong>{totals.H}</strong></span><span>{t.attendance_absent}: <strong>{totals.A}</strong></span><span>{t.attendance_ot_hours}: <strong>{totals.otHalfHours/2}</strong></span><span>{t.attendance_total_wage}: <strong>{exactMoney(totals.wage)}</strong></span></div>
 {!data.records.length?<p className="muted">{t.attendance_report_empty}</p>:<div className="attendance-table-scroll">{p.mode==="day"?<table className="attendance-table"><thead><tr>{[t.worker_name,t.trade,t.attendance_actual_site,t.status_label,t.attendance_ot_hours,t.daily_wage,t.overtime_rate,t.attendance_day_wage,t.attendance_remark].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{[...data.records].sort((a,b)=>a.name.localeCompare(b.name)||a.workerId.localeCompare(b.workerId)).map(r=><tr key={r.workerId}><th scope="row">{r.name}</th><td>{tradeName(r.tradeKey??"unknown")}{r.tradeFallback&&<span className="muted text-xs block">{t.attendance_trade_legacy_badge}</span>}</td><td>{sites.get(r.siteId)??"—"}</td><td>{r.status}</td><td>{r.otHalfHours/2}</td><td>{exactMoney(r.rateSnapshotPaise)}</td><td>{exactMoney(r.otRateSnapshotPaise)}</td><td>{exactMoney(r.wagePaise)}</td><td>{r.remark}</td></tr>)}</tbody></table>:<table className="attendance-table muster-table"><thead><tr><th>{t.worker_name}</th>{days.map(d=><th key={d}>{d}</th>)}<th>P</th><th>H</th><th>A</th><th>OT</th><th>{t.attendance_total_wage}</th></tr></thead><tbody>{musterRows(data.records).map(r=><tr key={r.id}><th scope="row">{r.name}</th>{days.map(d=><td key={d} data-mark={r.days[d]?.status} title={r.days[d]?sites.get(r.days[d].siteId):undefined}>{r.days[d]?markCell(r.days[d].status,r.days[d].otHalfHours):""}</td>)}<td>{r.P}</td><td>{r.H}</td><td>{r.A}</td><td>{r.otHalfHours/2}</td><td>{exactMoney(r.wage)}</td></tr>)}</tbody></table>}</div>}</>}
 </section></div>;
}
