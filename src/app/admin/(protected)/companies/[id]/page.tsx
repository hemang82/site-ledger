import Link from "next/link";
import {notFound} from "next/navigation";
import {requirePlatformAdmin} from "@/modules/platform/guard";
import {getMessages} from "@/lib/i18n";
import {Organization,Membership,User,Role} from "@/modules/auth/models";
import {SubscriptionPayment,SubscriptionPeriod} from "@/modules/billing/models";
import {availablePlans,indiaToday,pageNumber} from "@/modules/billing/read";
import {CompanyEditForm,PaymentForm,TrialForm} from "@/components/billing-forms";
import {BillingStatus,PeriodRecord,PaymentRecord,Pagination} from "@/components/billing-records";
import {objectIdSchema} from "@/modules/auth/validation";
export default async function CompanyDetail({params,searchParams}:{params:Promise<{id:string}>;searchParams:Promise<{page?:string}>}){
 const [,t,{id},query]=await Promise.all([requirePlatformAdmin(),getMessages(),params,searchParams]);
 if(!objectIdSchema.safeParse(id).success)notFound();
 const org=await Organization.findById(id).lean();if(!org)notFound();
 const now=new Date(),page=pageNumber(query.page),size=30;
 const [members,total,periods,payments,plans,pending,periodCount]=await Promise.all([Membership.find({organizationId:id}).sort({createdAt:1,_id:1}).skip((page-1)*size).limit(size).lean(),Membership.countDocuments({organizationId:id}),SubscriptionPeriod.find({organizationId:id}).sort({startsAt:-1}).limit(20).lean(),SubscriptionPayment.find({organizationId:id}).sort({createdAt:-1}).limit(20).lean(),availablePlans(),SubscriptionPayment.exists({organizationId:id,status:"pending"}),SubscriptionPeriod.countDocuments({organizationId:id})]);
 const [users,roles]=await Promise.all([User.find({_id:{$in:members.map(m=>m.userId)}}).select("name email status").lean(),Role.find({organizationId:id,_id:{$in:members.map(m=>m.roleId).filter(Boolean)}}).select("name active").lean()]);
 return <div className="grid gap-5"><Link href="/admin/companies" className="auth-link text-sm">{t.companies}</Link><div className="page-heading"><div className="min-w-0"><h1 className="break-words">{org.name}</h1><p className="muted">{t.company_management}</p></div><BillingStatus t={t} status={org.status}/></div><section className="panel"><h2 className="mb-4">{t.company_settings}</h2><CompanyEditForm key={org.name+org.status} t={t} company={{id,name:org.name,status:org.status}}/></section>
 <section className="panel"><h2 className="mb-4">{t.members} · {total}</h2>{members.map(m=>{const u=users.find(u=>String(u._id)===String(m.userId));const role=roles.find(r=>String(r._id)===String(m.roleId));return <div className="billing-row" key={String(m._id)}><div className="min-w-0"><strong className="break-words">{u?.name??"—"}</strong><p className="muted text-sm break-all">{u?.email??"—"}</p><p className="text-sm">{String(m.userId)===String(org.ownerId)?t.owner:role?.name??t.member}</p></div><span className="state-chip" data-tone={m.status==="active"&&u?.status==="active"?"success":"warning"}>{m.status==="active"&&u?.status==="active"?t.active:t.inactive}</span></div>;})}<Pagination t={t} base={"/admin/companies/"+id} page={page} total={total} size={size}/></section>
 {org.status!=="suspended"&&periodCount===0&&!pending&&<section className="panel"><h2 className="mb-4">{t.start_trial}</h2><TrialForm t={t} organizationId={id} plans={plans}/></section>}
 <section className="panel"><h2 className="mb-4">{t.subscription_history}</h2>{!periods.length?<p className="muted">{t.no_subscriptions}</p>:periods.map(p=><PeriodRecord key={String(p._id)} t={t} period={p} now={now}/>)}<p className="muted text-sm mt-3">{t.recent_20}</p></section>
 {org.status!=="suspended"&&!pending&&<section className="panel"><h2 className="mb-4">{t.record_payment}</h2><PaymentForm t={t} organizationId={id} plans={plans} today={indiaToday(now)} admin/></section>}
 <section className="panel grid gap-3"><h2>{t.payment_history}</h2>{pending&&<Link className="auth-link" href="/admin/payments">{t.pending_review}</Link>}{!payments.length&&<p className="muted">{t.no_payments}</p>}{payments.map(p=><div className="payment-review" key={String(p._id)}><PaymentRecord t={t} payment={p}/></div>)}<p className="muted text-sm">{t.recent_20}</p></section></div>;
}
