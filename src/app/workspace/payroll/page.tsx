import Link from "next/link";
import {randomUUID} from "node:crypto";
import {redirect} from "next/navigation";
import {Wallet,ChevronRight,CalendarDays} from "lucide-react";
import {requireTenant} from "@/modules/auth/session";
import {getMessages} from "@/lib/i18n";
import {indiaToday,pageNumber} from "@/modules/billing/read";
import {canListPayroll,canPostPayroll} from "@/modules/finance/access";
import {payrollWorkerList,payrollDetails} from "@/modules/finance/read";
import {dateOnlySchema,safeSearch,dateLabel} from "@/modules/masters/policy";
import {Pagination} from "@/components/billing-records";
import {LabourSettlement,LabourVoid} from "@/components/labour-settlement";
import {exactMoney} from "@/modules/attendance/policy";
export default async function Payroll({searchParams}:{searchParams:Promise<Record<string,unknown>>}){
 const [ctx,t,params]=await Promise.all([requireTenant(),getMessages(),searchParams]);
 if(!canListPayroll(ctx))redirect("/no-access");
 const q=safeSearch(params.q),today=indiaToday(),worker=typeof params.worker==="string"?params.worker:"",page=pageNumber(params.page),size=25;
 const valid=(v:unknown)=>typeof v==="string"&&dateOnlySchema.safeParse(v).success&&v<=today?v:"";
 const from=valid(params.from)||"1900-01-01",to=valid(params.to)||today,end=to<from?from:to,organizationId=String(ctx.organization._id),canPost=canPostPayroll(ctx);
 const [list,details]=await Promise.all([worker?null:payrollWorkerList(ctx,q,page,size),worker?payrollDetails(ctx,worker,from,end,page,size):null]);
 if(worker&&!details)redirect("/no-access");
 return <div className="grid gap-5"><div className="page-heading"><div><h1>{t.finance_payroll}</h1><p className="muted">{t.finance_payroll_desc}</p></div><Link className="button secondary" href="/workspace/attendance"><CalendarDays size={18}/>{t.attendance_daily_register}</Link></div>
 {list?<section className="panel grid gap-3"><h2>{t.finance_select_worker}</h2><form className="flex flex-wrap gap-2 items-end" action="/workspace/payroll"><label className="flex-1">{t.search_workers}<input name="q" defaultValue={q} maxLength={120}/></label><button className="button">{t.search}</button></form>{list.workers.map(w=><Link key={String(w._id)} className="master-record flex justify-between items-center gap-2" href={"/workspace/payroll?worker="+w._id}><strong>{w.name}</strong><span className="muted text-sm flex items-center gap-2"><span className={BigInt(w.payable)>BigInt(0)?"bank-negative":"bank-positive"}>{BigInt(w.payable)<BigInt(0)?t.finance_advance:t.finance_payable}: {exactMoney(BigInt(w.payable)<BigInt(0)?-BigInt(w.payable):BigInt(w.payable))}</span><ChevronRight size={18}/></span></Link>)}{!list.workers.length&&<p className="muted">{t.no_workers}</p>}<Pagination t={t} base="/workspace/payroll" page={page} size={size} total={list.total} filters={{q}}/></section>:details&&<>
 <section className="panel grid gap-4"><div className="flex flex-wrap items-center justify-between gap-3"><h2>{details.worker.name}</h2><Link href="/workspace/payroll" className="button secondary">{t.finance_select_worker}</Link></div>
 <div className="bank-current-balance"><span>{details.balance.payable<0?t.finance_advance:t.finance_payable} · {dateLabel(end)}</span><strong>{exactMoney(details.balance.payable<0?-details.balance.payable:details.balance.payable)}</strong></div>
 <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">{[{label:t.finance_carried,value:details.balance.carried},{label:t.finance_earned,value:details.balance.earned},{label:t.finance_upad,value:details.upad},{label:t.labour_settled_total,value:details.settled}].map(m=><div className="hajari-metric" key={m.label}><span className="muted text-sm">{m.label}</span><strong className="break-all tabular-nums">{exactMoney(m.value)}</strong></div>)}</div>
 <form action="/workspace/payroll" className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] items-end"><input type="hidden" name="worker" value={worker}/><label>{t.finance_from_date}<input type="date" name="from" defaultValue={from==="1900-01-01"?"":from} max={today}/></label><label>{t.finance_to_date}<input type="date" name="to" defaultValue={end} max={today}/></label><button className="button">{t.search}</button></form></section>
 {canPost&&details.balance.payable>BigInt(0)&&<section className="panel grid gap-3"><h2 className="flex items-center gap-2"><Wallet size={20}/>{t.labour_settle}</h2><p className="muted text-sm">{t.finance_payroll_note}</p><LabourSettlement key={worker+end+String(details.balance.payable)} t={t} organizationId={organizationId} worker={worker} date={end} due={String(details.balance.payable)} creationKey={randomUUID()}/></section>}
 <section className="panel grid gap-3"><h2>{t.labour_history} · {details.total}</h2>{!details.payments.length&&<p className="muted">{t.finance_no_entries}</p>}
 {details.payments.map(p=><article className="master-record grid gap-2" key={p.id}><div className="flex justify-between gap-2 items-center"><div><strong>{p.type==="attendance"?t.attendance_daily_register:t[`finance_${p.type}`]}</strong><p className="muted text-sm">{dateLabel(p.date)} {p.attendanceStatus&&" · "+({P:t.attendance_present,H:t.attendance_half,A:t.attendance_absent}[p.attendanceStatus]??"")}{p.otHalfHours?" · OT "+p.otHalfHours/2+"h":""}</p></div><strong className={(p.type==="attendance"?"bank-positive":"bank-negative")+" tabular-nums "+(p.status==="void"?"line-through":"")}>{p.type==="attendance"?"+":"−"}{exactMoney(p.amountPaise)}</strong></div>
 {p.status==="void"&&<span className="state-chip" data-tone="warning">{t.finance_status_void}</span>}{p.legacy&&<span className="muted text-xs">{t.finance_legacy_locked}</span>}{(p.note||p.voidReason)&&<p className="text-sm break-words">{[p.note,p.voidReason].filter(Boolean).join(" · ")}</p>}
 {canPost&&p.type!=="attendance"&&!p.legacy&&p.status==="posted"&&<details className="master-details"><summary className="cursor-pointer text-brand">{t.manage_record}</summary><LabourVoid t={t} organizationId={organizationId} id={p.id} revision={p.revision}/></details>}</article>)}
 <Pagination t={t} base="/workspace/payroll" page={page} size={size} total={details.total} filters={{worker,from,to:end}}/></section></>}
 </div>;
}
