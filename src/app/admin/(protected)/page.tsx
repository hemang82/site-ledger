import Link from "next/link";
import {Building2,CheckCircle2,Clock,Wallet,CalendarClock,Layers3} from "lucide-react";
import {requirePlatformAdmin} from "@/modules/platform/guard";
import {getMessages} from "@/lib/i18n";
import {Organization} from "@/modules/auth/models";
import {SubscriptionPayment,SubscriptionPeriod,SubscriptionPlan} from "@/modules/billing/models";
import {BillingStatus} from "@/components/billing-records";
export default async function AdminOverview(){
 const [admin,t]=await Promise.all([requirePlatformAdmin(),getMessages()]);
 const now=new Date();
 const [companies,active,pending,suspended,current,plans,latest]=await Promise.all([
  Organization.countDocuments(),Organization.countDocuments({status:"active"}),SubscriptionPayment.countDocuments({status:"pending"}),Organization.countDocuments({status:"suspended"}),
  SubscriptionPeriod.countDocuments({kind:"paid",startsAt:{$lte:now},endsAt:{$gt:now}}),SubscriptionPlan.countDocuments({active:true}),Organization.find().sort({createdAt:-1,_id:-1}).limit(6).lean()
 ]);
 return <div className="grid gap-5"><div className="page-heading"><div><h1>{t.platform_admin}</h1><p className="muted">{t.welcome}, {admin.name}</p></div></div>
 <section className="workspace-banner"><div><h2>{t.platform_overview}</h2><p>{t.platform_overview_desc}</p></div><Link className="button" href="/admin/companies">{t.companies}</Link></section>
 <section className="grid gap-4 grid-cols-2 lg:grid-cols-3">{[{title:t.companies,value:companies,Icon:Building2,href:"/admin/companies"},{title:t.active_companies,value:active,Icon:CheckCircle2,href:"/admin/companies?status=active"},{title:t.suspended,value:suspended,Icon:Clock,href:"/admin/companies?status=suspended"},{title:t.pending_review,value:pending,Icon:Wallet,href:"/admin/payments"},{title:t.current_paid_periods,value:current,Icon:CalendarClock,href:"/admin/subscriptions"},{title:t.active_plans,value:plans,Icon:Layers3,href:"/admin/plans"}].map(({title,value,Icon,href})=><Link href={href} key={title} className="panel min-w-0"><span className="metric-icon mb-3"><Icon size={22}/></span><p className="muted text-sm break-words">{title}</p><p className="text-3xl font-bold mt-1 tabular-nums">{value}</p></Link>)}</section>
 <section className="panel grid gap-2"><h2>{t.recent_companies}</h2>{!latest.length&&<p className="muted">{t.no_companies}</p>}{latest.map(o=><div className="billing-row" key={String(o._id)}><Link className="auth-link break-words min-w-0" href={"/admin/companies/"+o._id}>{o.name}</Link><BillingStatus t={t} status={o.status}/></div>)}</section></div>;
}
