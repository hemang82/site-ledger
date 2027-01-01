import Link from "next/link";
import {billingDate,money,periodState} from "@/modules/billing/policy";
import type en from "@/messages/en.json";
type T=typeof en;
type Period={kind:string;startsAt:Date;endsAt:Date;plan:{name:string;version:number;siteLimit:number;userLimit:number};cycle?:string|null};
type Payment={status:string;amountPaise:number;reference:string;method:string;paidAt:Date;plan:{name:string;version:number};cycle:string;note?:string|null;reviewNote?:string|null;reviewedAt?:Date|null};
export function BillingStatus({t,status}:{t:T;status:string}){
 const tone=["active","approved","paid_active","trial"].includes(status)?"success":["suspended","rejected","expired"].includes(status)?"danger":"warning";
 const key:Record<string,keyof T>={active:"active",pending:"pending_status",pending_review:"pending_review",suspended:"suspended",approved:"payment_approved",rejected:"payment_rejected",paid_active:"paid_active",trial:"trial",expired:"expired",scheduled:"scheduled"};
 return <span className="state-chip" data-tone={tone}>{t[key[status]??"pending_status"]}</span>;
}
export function PeriodRecord({t,period,now}:{t:T;period:Period;now:Date}){
 return <div className="billing-row"><div className="min-w-0"><strong className="break-words">{period.plan.name}</strong><p className="muted text-sm">{t.plan_version} {period.plan.version} · {period.kind==="trial"?t.trial:t[period.cycle==="yearly"?"yearly":"monthly"]}</p><p className="text-sm mt-1">{billingDate(period.startsAt)} – {billingDate(period.endsAt)}</p><p className="muted text-sm">{t.site_limit}: {period.plan.siteLimit} · {t.user_limit}: {period.plan.userLimit}</p></div><BillingStatus t={t} status={periodState(period,now)}/></div>;
}
export function PaymentRecord({t,payment}:{t:T;payment:Payment}){
 return <div className="grid gap-2"><div className="flex flex-wrap gap-2 justify-between items-start"><div className="min-w-0"><strong className="text-xl tabular-nums">{money(payment.amountPaise)}</strong><p className="muted text-sm break-words">{payment.plan.name} · {t[payment.cycle==="yearly"?"yearly":"monthly"]} · {t.plan_version} {payment.plan.version}</p></div><BillingStatus t={t} status={payment.status==="pending"?"pending_review":payment.status}/></div><dl className="grid gap-x-4 gap-y-2 grid-cols-2 text-sm"><div><dt className="muted">{t.payment_reference}</dt><dd className="break-all">{payment.reference}</dd></div><div><dt className="muted">{t.payment_method}</dt><dd>{({upi:"UPI",bank_transfer:t.bank_transfer,cash:t.cash,cheque:t.cheque})[payment.method]}</dd></div><div><dt className="muted">{t.payment_date}</dt><dd>{billingDate(payment.paidAt)}</dd></div>{payment.reviewedAt&&<div><dt className="muted">{t.review_date}</dt><dd>{billingDate(payment.reviewedAt)}</dd></div>}</dl>{payment.note&&<p className="text-sm break-words"><span className="muted">{t.payment_note}: </span>{payment.note}</p>}{payment.reviewNote&&<p className="text-sm break-words"><span className="muted">{t.review_note}: </span>{payment.reviewNote}</p>}</div>;
}
export function Pagination({t,base,page,total,size,filters={}}:{t:T;base:string;page:number;total:number;size:number;filters?:Record<string,string>}){
 const url=(n:number)=>base+"?"+new URLSearchParams({...filters,page:String(n)}).toString();
 return <nav aria-label={t.pagination} className="flex flex-wrap gap-2 items-center justify-between"><span className="muted text-sm">{t.page} {page} / {Math.max(1,Math.ceil(total/size))} · {total} {t.records}</span><div className="flex gap-2">{page>1&&<Link className="button secondary" href={url(page-1)}>{t.previous}</Link>}{page*size<total&&<Link className="button secondary" href={url(page+1)}>{t.next}</Link>}</div></nav>;
}
