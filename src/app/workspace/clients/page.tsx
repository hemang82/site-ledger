import {redirect} from "next/navigation";
import {requireTenant,hasPermission} from "@/modules/auth/session";
import {getMessages,getLocale} from "@/lib/i18n";
import {Client} from "@/modules/masters/models";
import {safeSearch,searchPattern} from "@/modules/masters/policy";
import {pageNumber} from "@/modules/billing/read";
import {Pagination} from "@/components/billing-records";
import {ClientForm,ArchiveForm} from "@/components/master-forms";
export default async function Clients({searchParams}:{searchParams:Promise<{q?:string;status?:string;page?:string}>}){
 const [ctx,t,lang,params]=await Promise.all([requireTenant(),getMessages(),getLocale(),searchParams]);
 if(!hasPermission(ctx,"clients.view"))redirect("/no-access");
 const org=ctx.organization._id,organizationId=String(org),page=pageNumber(params.page),size=20,q=safeSearch(params.q);
 const status=params.status==="archived"?"archived":params.status==="all"?"all":"active";
 const filter={organizationId:org,...(status==="all"?{}:{archived:status==="archived"}),...(q?{name:{$regex:searchPattern(q),$options:"i"}}:{})};
 const [clients,total]=await Promise.all([Client.find(filter).sort({name:1,_id:1}).skip((page-1)*size).limit(size).lean(),Client.countDocuments(filter)]);
 const create=hasPermission(ctx,"clients.create"),edit=hasPermission(ctx,"clients.update");
 return <div className="grid gap-5"><div className="page-heading"><div><h1>{t.clients}</h1><p className="muted">{t.clients_desc}</p></div></div>
 {create&&<details className="panel master-details"><summary className="cursor-pointer font-semibold text-brand">{t.create_client}</summary><div className="mt-4"><ClientForm t={t} lang={lang} organizationId={organizationId}/></div></details>}
 <section className="panel"><form action="/workspace/clients" className="grid gap-3 sm:grid-cols-[1fr_180px_auto] sm:items-end"><label>{t.search_client}<input defaultValue={q} name="q" maxLength={120}/></label><label>{t.status_label}<select name="status" defaultValue={status}><option value="active">{t.active}</option><option value="archived">{t.archived}</option><option value="all">{t.all_records}</option></select></label><button className="button">{t.search}</button></form></section>
 <section className="panel grid gap-3"><h2>{t.clients} · {total}</h2>{!clients.length&&<p className="muted">{t.no_clients}</p>}{clients.map(c=><article className="master-record" key={String(c._id)}><div className="flex gap-2 flex-wrap items-start justify-between"><div className="min-w-0"><strong className="break-words">{c.name}</strong><p className="muted text-sm break-words">{c.billingAddress}</p></div><span className="state-chip" data-tone={c.archived?"warning":"success"}>{c.archived?t.archived:t.active}</span></div><div className="grid gap-2 sm:grid-cols-2 text-sm"><p className="break-all"><span className="muted">GSTIN: </span>{c.gstin||"—"}</p><p className="break-all"><span className="muted">PAN: </span>{c.pan||"—"}</p><p className="break-all"><span className="muted">{t.contact_person}: </span>{c.contactPerson||"—"} {c.phone||""}</p><p className="break-all"><span className="muted">{t.email}: </span>{c.email||"—"}</p></div>{edit&&<details className="master-details"><summary className="cursor-pointer text-brand font-semibold">{c.archived?t.restore_record:t.manage_record}</summary><div className="grid gap-4 mt-3">{!c.archived&&<ClientForm key={c.revision} t={t} lang={lang} organizationId={organizationId} client={{id:String(c._id),revision:c.revision,name:c.name,billingAddress:c.billingAddress,stateCode:c.stateCode,pan:c.pan,gstin:c.gstin,contactPerson:c.contactPerson,phone:c.phone,email:c.email}}/>}<ArchiveForm t={t} organizationId={organizationId} id={String(c._id)} revision={c.revision} archived={c.archived} kind="client"/></div></details>}</article>)}<Pagination t={t} base="/workspace/clients" page={page} total={total} size={size} filters={{q,status}}/></section></div>;
}
