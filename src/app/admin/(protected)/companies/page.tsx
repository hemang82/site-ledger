import Link from "next/link";
import {emailAuthEnabled} from "@/modules/auth/email-policy";
import {requirePlatformAdmin} from "@/modules/platform/guard";
import {getMessages} from "@/lib/i18n";
import {Organization,User} from "@/modules/auth/models";
import {OwnerInvite} from "@/modules/platform/models";
import {CompanyInviteForm,OwnerRevokeForm} from "@/components/admin-forms";
import {BillingStatus,Pagination} from "@/components/billing-records";
import {pageNumber} from "@/modules/billing/read";
export default async function Companies({searchParams}:{searchParams:Promise<{page?:string;q?:string;status?:string}>}){
 const [,t,params]=await Promise.all([requirePlatformAdmin(),getMessages(),searchParams]);
 const page=pageNumber(params.page),size=25;
 const status=["pending","active","suspended"].includes(params.status??"")?params.status as "active"|"pending"|"suspended":"all";
 const q=typeof params.q==="string"?params.q.trim().slice(0,120):"";
 const regex=q.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
 const filter={...(status!=="all"?{status}:{}),...(q?{name:{$regex:regex,$options:"i"}}:{})};
 const [orgs,total,invites]=await Promise.all([Organization.find(filter).sort({createdAt:-1,_id:-1}).skip((page-1)*size).limit(size).lean(),Organization.countDocuments(filter),OwnerInvite.find({expiresAt:{$gt:new Date()}}).sort({createdAt:-1}).limit(100).lean()]);
 const owners=await User.find({_id:{$in:orgs.map(o=>o.ownerId)}}).select("email name").lean();
 return <div className="grid gap-5"><div className="page-heading"><div><h1>{t.companies}</h1><p className="muted">{t.company_management}</p></div></div><section className="panel"><form className="grid gap-3 sm:grid-cols-[1fr_180px_auto] sm:items-end" action="/admin/companies"><label>{t.search_company}<input name="q" defaultValue={q} maxLength={120}/></label><label>{t.status_label}<select name="status" defaultValue={status}><option value="all">{t.all_records}</option><option value="pending">{t.pending_status}</option><option value="active">{t.active}</option><option value="suspended">{t.suspended}</option></select></label><button className="button">{t.search}</button></form></section>
 <section className="panel grid gap-2"><h2>{t.companies} · {total}</h2>{orgs.length?orgs.map(o=><div className="billing-row" key={String(o._id)}><div className="min-w-0"><strong className="break-words">{o.name}</strong><p className="muted text-sm break-all">{owners.find(u=>String(u._id)===String(o.ownerId))?.email??"—"}</p></div><div className="flex items-center gap-2 flex-wrap"><BillingStatus t={t} status={o.status}/><Link className="button secondary" href={"/admin/companies/"+o._id}>{t.view_company}</Link></div></div>):<p className="muted">{t.no_companies}</p>}<Pagination t={t} base="/admin/companies" page={page} total={total} size={size} filters={{q,status}}/></section>
 <section className="panel"><h2 className="mb-4">{t.invite_owner}</h2>{emailAuthEnabled()?<CompanyInviteForm t={t}/>:<p className="muted">{t.invites_paused}</p>}</section>
 {invites.length>0&&<section className="panel"><h2 className="mb-3">{t.pending_invites}</h2>{invites.map(i=><div className="invite-row" key={String(i._id)}><div className="min-w-0"><strong className="break-all">{i.company}</strong><p className="muted text-sm break-all">{i.email}</p></div><OwnerRevokeForm t={t} id={String(i._id)}/></div>)}</section>}</div>;
}
