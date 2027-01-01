import {redirect} from "next/navigation";
import {requireTenant} from "@/modules/auth/session";
import {getMessages} from "@/lib/i18n";
import {SubscriptionPeriod,SubscriptionPayment} from "@/modules/billing/models";
import {availablePlans,indiaToday,pageNumber} from "@/modules/billing/read";
import {money} from "@/modules/billing/policy";
import {PeriodRecord,PaymentRecord,Pagination} from "@/components/billing-records";
import {PaymentForm} from "@/components/billing-forms";
export default async function OwnerSubscription({searchParams}:{searchParams:Promise<{page?:string;history?:string}>}){
 const [ctx,t,params]=await Promise.all([requireTenant(),getMessages(),searchParams]);
 if(!ctx.owner)redirect("/no-access");
 const organizationId=String(ctx.organization._id),now=new Date();
 const page=pageNumber(params.page),size=20,history=params.history==="periods"?"periods":"payments";
 const [periods,payments,plans,pending,periodTotal,paymentTotal]=await Promise.all([SubscriptionPeriod.find({organizationId}).sort({startsAt:-1,_id:-1}).skip(history==="periods"?(page-1)*size:0).limit(size).lean(),SubscriptionPayment.find({organizationId}).sort({createdAt:-1,_id:-1}).skip(history==="payments"?(page-1)*size:0).limit(size).lean(),availablePlans(),SubscriptionPayment.exists({organizationId,status:"pending"}),SubscriptionPeriod.countDocuments({organizationId}),SubscriptionPayment.countDocuments({organizationId})]);
 const current=await SubscriptionPeriod.findOne({organizationId,startsAt:{$lte:now},endsAt:{$gt:now}}).lean();
 return <div className="grid gap-5"><div className="page-heading"><div><h1>{t.subscriptions}</h1><p className="muted">{t.owner_subscription_desc}</p></div></div><section className="panel"><h2>{t.current_period}</h2>{current?<PeriodRecord t={t} period={current} now={now}/>:<p className="muted mt-2">{t.no_current_subscription}</p>}<p className="muted text-sm mt-3">{t.expiry_note}</p></section>
 <section><h2 className="mb-3">{t.available_plans}</h2>{!plans.length?<p className="panel muted">{t.no_plans}</p>:<div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{plans.map(p=><article key={p.id} className="panel grid gap-3 min-w-0"><h2 className="break-words">{p.name}</h2><div className="billing-price"><strong>{money(p.monthly)}</strong><span>{t.monthly}</span><span>{money(p.yearly)} / {t.yearly}</span></div><p className="muted text-sm">{t.site_limit}: {p.siteLimit} · {t.user_limit}: {p.userLimit} · {t.trial_days}: {p.trialDays}</p><div className="flex flex-wrap gap-2">{p.features.map(f=><span key={f} className="state-chip">{t[("feature_"+f) as keyof typeof t]}</span>)}</div></article>)}</div>}<p className="muted text-sm mt-3">{t.plan_limits_note}</p></section>
 <section className="panel"><h2 className="mb-4">{t.record_payment}</h2>{pending?<p className="status" data-tone="warning">{t.payment_pending_exists}</p>:<PaymentForm t={t} organizationId={organizationId} plans={plans} today={indiaToday(now)}/>}</section>
 <section className="panel"><h2>{t.subscription_history}</h2>{!periods.length?<p className="muted mt-2">{t.no_subscriptions}</p>:periods.map(p=><PeriodRecord key={String(p._id)} t={t} period={p} now={now}/>)}<Pagination t={t} base="/workspace/subscription" page={history==="periods"?page:1} total={periodTotal} size={size} filters={{history:"periods"}}/></section>
 <section className="panel grid gap-3"><h2>{t.payment_history}</h2>{!payments.length&&<p className="muted">{t.no_payments}</p>}{payments.map(p=><div key={String(p._id)} className="payment-review"><PaymentRecord t={t} payment={p}/></div>)}<Pagination t={t} base="/workspace/subscription" page={history==="payments"?page:1} total={paymentTotal} size={size} filters={{history:"payments"}}/></section></div>;
}
