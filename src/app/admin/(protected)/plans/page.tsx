import {requirePlatformAdmin} from "@/modules/platform/guard";
import {getMessages} from "@/lib/i18n";
import {SubscriptionPlan} from "@/modules/billing/models";
import {pageNumber} from "@/modules/billing/read";
import {money} from "@/modules/billing/policy";
import {PlanForm,PlanAvailability} from "@/components/billing-forms";
import {Pagination} from "@/components/billing-records";
export default async function Plans({searchParams}:{searchParams:Promise<{page?:string}>}){
 const [,t,params]=await Promise.all([requirePlatformAdmin(),getMessages(),searchParams]);
 const page=pageNumber(params.page),size=12;
 const [plans,total]=await Promise.all([SubscriptionPlan.find().sort({createdAt:-1,_id:-1}).skip((page-1)*size).limit(size).lean(),SubscriptionPlan.countDocuments()]);
 return <div className="grid gap-5"><div className="page-heading"><div><h1>{t.plans}</h1><p className="muted">{t.plan_description}</p></div></div>
 <details className="panel"><summary className="cursor-pointer font-semibold text-brand">{t.create_plan}</summary><div className="mt-4"><PlanForm t={t}/></div></details>
 {!plans.length&&<p className="panel muted">{t.no_plans}</p>}
 <div className="grid gap-4 lg:grid-cols-2">{plans.map(p=>{
 const plan={id:String(p._id),name:p.name,version:p.version,monthly:p.monthly,yearly:p.yearly,trialDays:p.trialDays,siteLimit:p.siteLimit,userLimit:p.userLimit,features:p.features,active:p.active};
 return <article key={plan.id} className="panel grid gap-4 min-w-0"><div className="flex justify-between gap-2"><h2 className="break-words">{p.name}</h2><span className="state-chip" data-tone={p.active?"success":"warning"}>{p.active?t.active:t.inactive}</span></div><div className="billing-price"><strong>{money(p.monthly)} <small className="muted font-normal">/ {t.monthly}</small></strong><span>{money(p.yearly)} / {t.yearly}</span></div><p className="muted text-sm">{t.trial_days}: {p.trialDays} · {t.site_limit}: {p.siteLimit} · {t.user_limit}: {p.userLimit} · {t.plan_version} {p.version}</p><div className="flex flex-wrap gap-2">{p.features.map(f=><span key={f} className="state-chip">{t[("feature_"+f) as keyof typeof t]}</span>)}</div><details><summary className="cursor-pointer text-brand font-semibold">{t.edit_plan}</summary><div className="mt-4"><PlanForm key={p.version} t={t} plan={plan}/></div></details><PlanAvailability t={t} plan={plan}/></article>;
 })}</div><Pagination t={t} base="/admin/plans" page={page} total={total} size={size}/></div>;
}
