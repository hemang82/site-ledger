import {accountOptions} from "@/modules/finance/read";
import {canListPayroll,canPostPayroll} from "@/modules/finance/access";
import Link from "next/link";
import {redirect} from "next/navigation";
import {ChevronLeft,ChevronRight,CalendarDays,FileChartColumn} from "lucide-react";
import {requireTenant,hasPermission} from "@/modules/auth/session";
import {getMessages} from "@/lib/i18n";
import {indiaToday,pageNumber} from "@/modules/billing/read";
import {attendanceAnchor,canListAttendance,canViewAttendanceReport} from "@/modules/attendance/access";
import {attendanceSites,dailyAttendance,dailyUpadTotals} from "@/modules/attendance/read";
import {allowedAttendanceDate,shiftDate,exactMoney,maxBatch} from "@/modules/attendance/policy";
import {AttendanceSheet} from "@/components/attendance-sheet";
import {Pagination} from "@/components/billing-records";
export default async function AttendancePage({searchParams}:{searchParams:Promise<{date?:string;site?:string;page?:string}>}){
 const [ctx,t,params]=await Promise.all([requireTenant(),getMessages(),searchParams]);
 if(!canListAttendance(ctx))redirect("/no-access");
 const today=indiaToday(),date=typeof params.date==="string"&&allowedAttendanceDate(params.date,today)?params.date:today;
 const site=typeof params.site==="string"?params.site:"",page=pageNumber(params.page);
 const sites=await attendanceSites(ctx);if(site&&!sites.some(s=>s.id===site))redirect("/no-access");
 const data=await dailyAttendance(ctx,date,site,page,maxBatch);
 const showUpad=canListPayroll(ctx),canUpad=canPostPayroll(ctx);
 const [upadTotals,accounts]=await Promise.all([showUpad?dailyUpadTotals(ctx,date,data.rows.map(r=>r.workerId)):new Map<string,string>(),canUpad?accountOptions(ctx):[]]);
 const upadAccounts=accounts.filter(a=>a.active&&a.openingDate<=date&&hasPermission(ctx,"ledger.post",a.siteId||undefined)).map(({id,name,siteId,balance,type})=>({id,name,siteId,balance,type}));
 const link=(d:string)=>"/workspace/attendance?"+new URLSearchParams({date:d,site});
 const canBulk=hasPermission(ctx,"attendance.create",attendanceAnchor(ctx,site));
 const rows=data.rows.map(r=>{
  const siteId=String(r.siteId),permission=r.revision?"attendance.update":"attendance.create",canEdit=hasPermission(ctx,permission,siteId);
  return {...r,workerId:String(r.workerId),siteId,canEdit,savedUpad:showUpad?upadTotals.get(String(r.workerId))??"0":undefined,siteOptions:sites.filter(s=>s.id===siteId||canEdit&&!s.archived&&hasPermission(ctx,permission,s.id)).map(s=>({id:s.id,name:s.name+(s.archived?" ("+t.archived+")":"")}))};
 });
 return <div className="grid gap-5"><div className="page-heading"><div><h1>{t.attendance}</h1><p className="muted">{t.attendance_desc}</p></div>{canListPayroll(ctx)&&<Link className="button secondary" href="/workspace/payroll">{t.finance_payroll}</Link>}{canViewAttendanceReport(ctx,site)&&<Link className="button secondary" href={"/workspace/attendance/report?"+new URLSearchParams({mode:"day",date,site})}><FileChartColumn size={18}/>{t.attendance_report}</Link>}</div>
 <section className="panel grid gap-3"><div className="flex gap-2 flex-wrap items-center"><CalendarDays size={20}/><strong>{date}</strong><div className="flex gap-2 ml-auto">{date>"1900-01-01"&&<Link className="button secondary" href={link(shiftDate(date,-1))} aria-label={t.previous}><ChevronLeft size={18}/></Link>}<Link className="button secondary" href={link(today)}>{t.attendance_today}</Link>{date<today&&<Link className="button secondary" href={link(shiftDate(date,1))} aria-label={t.next}><ChevronRight size={18}/></Link>}</div></div>
 <form action="/workspace/attendance" className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end"><label>{t.attendance_date}<input type="date" name="date" min="1900-01-01" max={today} defaultValue={date} required/></label><label>{t.default_site}<select name="site" defaultValue={site}><option value="">{t.all_site_scope}</option>{sites.map(s=><option key={s.id} value={s.id}>{s.name}{s.archived?" ("+t.archived+")":""}</option>)}</select></label><button className="button">{t.attendance_review}</button></form></section>
 <section className="grid grid-cols-2 lg:grid-cols-4 gap-3" aria-label={t.attendance_saved_total}>{([{label:t.attendance_present,value:data.counts.P,tone:"success"},{label:t.attendance_half,value:data.counts.H,tone:"warning"},{label:t.attendance_absent,value:data.counts.A,tone:"danger"},{label:t.attendance_total_wage,value:exactMoney(data.wage),tone:"info"}]).map(m=><div key={m.label} className="panel hajari-metric"><span className="muted text-sm">{m.label}</span><strong className="tabular-nums" data-tone={m.tone}>{m.value}</strong></div>)}</section>
 <div className="muted text-sm grid gap-1"><p>{t.attendance_rates_note}</p><p>{t.attendance_ot_note}</p><p>{t.attendance_site_override_note}</p></div>
 <AttendanceSheet key={String(ctx.organization._id)+date+site+page} t={t} organizationId={String(ctx.organization._id)} date={date} site={site} rows={rows} canBulk={canBulk} canUpad={canUpad} upadAccounts={upadAccounts}/>
 <Pagination t={t} base="/workspace/attendance" page={page} size={maxBatch} total={data.total} filters={{date,site}}/>
 </div>;
}
