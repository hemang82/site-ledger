import {accountOptions} from "@/modules/finance/read";
import {canPostPayroll} from "@/modules/finance/access";
import Link from "next/link";
import {redirect} from "next/navigation";
import {ChevronLeft,ChevronRight,CalendarDays,FileChartColumn} from "lucide-react";
import {requireTenant,hasPermission} from "@/modules/auth/session";
import {getMessages} from "@/lib/i18n";
import {indiaToday,pageNumber} from "@/modules/billing/read";
import {safeSearch,dateLabel} from "@/modules/masters/policy";
import {WorkerTrade} from "@/modules/labor/models";
import {canListWorkers} from "@/modules/labor/access";
import {standardTrades} from "@/modules/labor/policy";
import {attendanceAnchor,canListAttendance,canViewAttendanceReport} from "@/modules/attendance/access";
import {attendanceSites,dailyAttendance} from "@/modules/attendance/read";
import {allowedAttendanceDate,attendanceTradeFilter,attendanceQuery,shiftDate,exactMoney,maxBatch} from "@/modules/attendance/policy";
import {AttendanceSheet} from "@/components/attendance-sheet";
import {Pagination} from "@/components/billing-records";
export default async function AttendancePage({searchParams}:{searchParams:Promise<{date?:string;site?:string;trade?:string;q?:string;page?:string}>}){
 const [ctx,t,params]=await Promise.all([requireTenant(),getMessages(),searchParams]);
 if(!canListAttendance(ctx))redirect("/no-access");
 const today=indiaToday(),date=typeof params.date==="string"&&allowedAttendanceDate(params.date,today)?params.date:today;
 const site=typeof params.site==="string"?params.site:"",page=pageNumber(params.page),parsedQuery=attendanceQuery.safeParse(safeSearch(params.q)),q=parsedQuery.success?parsedQuery.data:"",parsedTrade=attendanceTradeFilter.safeParse(params.trade),trade=parsedTrade.success?parsedTrade.data:"";
 const sites=await attendanceSites(ctx);if(site&&!sites.some(s=>s.id===site))redirect("/no-access");
 const canUpad=canPostPayroll(ctx);
 const [data,accounts]=await Promise.all([dailyAttendance(ctx,date,site,page,maxBatch,trade,q),canUpad?accountOptions(ctx):[]]);
 const validCustomIds=[...new Set(data.groups.map(g=>g.tradeKey))].filter(k=>/^[a-f0-9]{24}$/i.test(k));
 const custom=await WorkerTrade.find({organizationId:ctx.organization._id,_id:{$in:validCustomIds}}).select("name").lean();
 const tradeName=(key:string)=>standardTrades.some(x=>x===key)?t[`trade_${key as typeof standardTrades[number]}`]:custom.find(c=>String(c._id)===key)?.name??t.attendance_trade_unknown;
 const groupRows=data.groups.map(g=>({...g,label:tradeName(g.tradeKey)}));
 const upadAccounts=accounts.filter(a=>a.active&&a.openingDate<=date).map(({id,name,balance,type})=>({id,name,balance,type}));
 const link=(d:string,work=trade)=>"/workspace/attendance?"+new URLSearchParams({date:d,site,trade:work,q});
 const canBulk=hasPermission(ctx,"attendance.create",attendanceAnchor(ctx,site));
 const rows=data.rows.map(r=>{
  const siteId=String(r.siteId),permission=r.revision?"attendance.update":"attendance.create",canEdit=hasPermission(ctx,permission,siteId);
  return {...r,workerId:String(r.workerId),siteId,canEdit,siteOptions:sites.filter(s=>s.id===siteId||canEdit&&!s.archived&&hasPermission(ctx,permission,s.id)).map(s=>({id:s.id,name:s.name+(s.archived?" ("+t.archived+")":"")}))};
 });
 const metrics=[{label:t.attendance_present,value:data.counts.P,tone:"success"},{label:t.attendance_half,value:data.counts.H,tone:"warning"},{label:t.attendance_absent,value:data.counts.A,tone:"danger"},{label:t.attendance_unmarked,value:data.unmarked,tone:"info"}];
 return <div className="grid gap-5">
 <div className="page-heading"><div><h1>{t.attendance_daily_register}</h1><p className="muted">{t.attendance_register_desc}</p></div><div className="flex flex-wrap gap-2">{canListWorkers(ctx)&&hasPermission(ctx,"workers.create",attendanceAnchor(ctx,site))&&<Link className="button secondary" href={"/workspace/workers?"+new URLSearchParams({new:"1",site,trade})+"#add-worker"}>{t.add_worker}</Link>}{canViewAttendanceReport(ctx,site)&&<Link className="button secondary" href={"/workspace/attendance/report?"+new URLSearchParams({mode:"day",date,site,trade})}><FileChartColumn size={18}/>{t.attendance_report}</Link>}</div></div>
 <section className="panel grid gap-4">
  <div className="flex gap-2 flex-wrap items-center"><CalendarDays size={20}/><strong>{dateLabel(date)}{date===today?" · "+t.attendance_today:""}</strong><div className="flex gap-2 ml-auto">{date>"1900-01-01"&&<Link className="button secondary" href={link(shiftDate(date,-1))} aria-label={t.previous}><ChevronLeft size={18}/></Link>}{date!==today&&<Link className="button secondary" href={link(today)}>{t.attendance_today}</Link>}{date<today&&<Link className="button secondary" href={link(shiftDate(date,1))} aria-label={t.next}><ChevronRight size={18}/></Link>}</div></div>
  <form action="/workspace/attendance" className="hajari-filter">
   <input type="hidden" name="trade" value={trade}/>
   <label>{t.attendance_date}<input type="date" name="date" min="1900-01-01" max={today} defaultValue={date} required/></label>
   <label>{t.default_site}<select name="site" defaultValue={site}><option value="">{t.all_site_scope}</option>{sites.map(s=><option key={s.id} value={s.id}>{s.name}{s.archived?" ("+t.archived+")":""}</option>)}</select></label>
   <label>{t.search_workers}<input type="search" name="q" defaultValue={q} maxLength={120} placeholder={t.worker_name}/></label>
   <button className="button">{t.attendance_review}</button>
  </form>
  <div className="hajari-trade-nav" aria-label={t.trade}>
   <Link aria-current={!trade?"page":undefined} className="hajari-trade-chip" href={link(date,"")}>{t.all_trades}<span>{groupRows.reduce((n,g)=>n+g.total,0)}</span></Link>
   {groupRows.map(g=><Link key={g.tradeKey} aria-current={trade===g.tradeKey?"page":undefined} className="hajari-trade-chip" href={link(date,g.tradeKey)}>{g.label}<span>{g.total}</span></Link>)}
   {trade&&!groupRows.some(g=>g.tradeKey===trade)&&<Link aria-current="page" className="hajari-trade-chip" href={link(date)}>{tradeName(trade)}<span>0</span></Link>}
  </div>
 </section>
 <section className="panel hajari-summary" aria-label={t.attendance_saved_total}>
  <div className="flex justify-between flex-wrap gap-2 items-center"><h2>{t.attendance_saved_total}</h2><span className="muted text-sm">{data.total} {t.workers} · {trade?tradeName(trade):t.all_trades}</span></div>
  <div className="hajari-counts">{metrics.map(m=><div key={m.label} className="hajari-metric"><span className="muted text-xs">{m.label}</span><strong className="tabular-nums" data-tone={m.tone}>{m.value}</strong></div>)}</div>
  <div className="hajari-summary-money"><div className="hajari-metric"><span className="muted text-sm">{t.attendance_total_wage}</span><strong className="tabular-nums">{exactMoney(data.wage)}</strong></div>{data.upad!==undefined&&<div className="hajari-metric"><span className="muted text-sm">{t.attendance_upad_total_day}</span><strong className="tabular-nums">{exactMoney(data.upad)}</strong></div>}</div>
 {data.upad!==undefined&&<p className="muted text-xs">{t.attendance_upad_scope_note}</p>}
 </section>
 <AttendanceSheet key={String(ctx.organization._id)+date+site+trade+q+page} t={t} organizationId={String(ctx.organization._id)} date={date} site={site} trade={trade} q={q} rows={rows} groups={groupRows} canBulk={canBulk} canUpad={canUpad} upadAccounts={upadAccounts}/>
 <Pagination t={t} base="/workspace/attendance" page={page} size={maxBatch} total={data.total} filters={{date,site,trade,q}}/>
 <details className="muted text-sm"><summary className="cursor-pointer">{t.attendance_more_info}</summary><div className="mt-2 grid gap-1"><p>{t.attendance_rates_note}</p><p>{t.attendance_ot_note}</p><p>{t.attendance_site_override_note}</p><p>{t.attendance_trade_legacy_note}</p></div></details>
 </div>;
}
