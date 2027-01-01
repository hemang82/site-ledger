import Link from "next/link";
import {requirePlatformAdmin} from "@/modules/platform/guard";
import {getMessages} from "@/lib/i18n";
import {SubscriptionPeriod} from "@/modules/billing/models";
import {Organization} from "@/modules/auth/models";
import {pageNumber} from "@/modules/billing/read";
import {PeriodRecord,Pagination} from "@/components/billing-records";
export default async function Subscriptions({searchParams}:{searchParams:Promise<{page?:string;state?:string}>}){
 const [,t,params]=await Promise.all([requirePlatformAdmin(),getMessages(),searchParams]);
 const now=new Date(),page=pageNumber(params.page),size=20;
 const state=["current","scheduled","expired","all"].includes(params.state??"")?params.state!:"current";
 const filter=state==="current"?{startsAt:{$lte:now},endsAt:{$gt:now}}:state==="scheduled"?{startsAt:{$gt:now}}:state==="expired"?{endsAt:{$lte:now}}:{};
 const [periods,total]=await Promise.all([SubscriptionPeriod.find(filter).sort({startsAt:-1,_id:-1}).skip((page-1)*size).limit(size).lean(),SubscriptionPeriod.countDocuments(filter)]);
 const orgs=await Organization.find({_id:{$in:periods.map(p=>p.organizationId)}}).select("name status").lean();
 const names=new Map(orgs.map(o=>[String(o._id),o.name]));
 return <div className="grid gap-5"><div className="page-heading"><div><h1>{t.subscriptions}</h1><p className="muted">{t.expiry_note}</p></div></div><div className="panel flex flex-wrap gap-2">{["current","scheduled","expired","all"].map(s=><Link key={s} aria-current={state===s?"page":undefined} className={"button "+(s===state?"":"secondary")} href={"/admin/subscriptions?state="+s}>{s==="current"?t.current_period:s==="scheduled"?t.scheduled:s==="expired"?t.expired:t.all_records}</Link>)}</div>{!periods.length&&<p className="panel muted">{t.no_subscriptions}</p>}{periods.map(p=><article className="panel" key={String(p._id)}><Link className="auth-link font-semibold break-words" href={"/admin/companies/"+p.organizationId}>{names.get(String(p.organizationId))??"—"}</Link><PeriodRecord t={t} period={p} now={now}/></article>)}<Pagination t={t} base="/admin/subscriptions" page={page} total={total} size={size} filters={{state}}/></div>;
}
