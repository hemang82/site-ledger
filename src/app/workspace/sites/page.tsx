import {redirect} from "next/navigation";
import {requireTenant,hasPermission} from "@/modules/auth/session";
import {getMessages} from "@/lib/i18n";
import {Site,Client} from "@/modules/masters/models";
import {canListSites,siteScope} from "@/modules/masters/access";
import {safeSearch,searchPattern,dateLabel} from "@/modules/masters/policy";
import {pageNumber,indiaToday} from "@/modules/billing/read";
import {money} from "@/modules/billing/policy";
import {Pagination} from "@/components/billing-records";
import {SiteForm,ArchiveForm} from "@/components/master-forms";
export default async function Sites({searchParams}:{searchParams:Promise<{q?:string;status?:string;page?:string}>}){
 const [ctx,t,params]=await Promise.all([requireTenant(),getMessages(),searchParams]);
 if(!canListSites(ctx))redirect("/no-access");
 const org=ctx.organization._id,organizationId=String(org),page=pageNumber(params.page),size=20,q=safeSearch(params.q),today=indiaToday();
 const status=params.status==="active"||params.status==="completed"||params.status==="on_hold"||params.status==="archived"?params.status:"all";
 const filter={...siteScope(ctx),archived:status==="archived",...(["active","completed","on_hold"].includes(status)?{status:status as "active"|"completed"|"on_hold"}:{}),...(q?{$or:[{name:{$regex:searchPattern(q),$options:"i"}},{location:{$regex:searchPattern(q),$options:"i"}}]}:{})};
 const [sites,total]=await Promise.all([Site.find(filter).sort({name:1,_id:1}).skip((page-1)*size).limit(size).lean(),Site.countDocuments(filter)]);
 const choose=hasPermission(ctx,"clients.view"),create=hasPermission(ctx,"sites.view")&&hasPermission(ctx,"sites.create");
 // Restricted staff only receive the names of clients linked to the sites they can view.
 const linked=await Client.find({organizationId:org,_id:{$in:sites.map(s=>s.clientId).filter(Boolean)}}).select("name archived").lean();
 const all=choose?await Client.find({organizationId:org,archived:false}).select("name archived").sort({name:1}).lean():[];
 const options=[...all,...linked.filter(c=>!all.some(a=>String(a._id)===String(c._id)))].map(c=>({id:String(c._id),name:c.name,archived:c.archived}));
 return <div className="grid gap-5"><div className="page-heading"><div><h1>{t.sites}</h1><p className="muted">{t.sites_desc}</p></div></div>
 {create&&<details className="panel master-details"><summary className="cursor-pointer font-semibold text-brand">{t.create_site}</summary><div className="mt-4"><SiteForm t={t} today={today} organizationId={organizationId} clients={options} canChooseClient={choose}/></div></details>}
 <section className="panel"><form action="/workspace/sites" className="grid gap-3 sm:grid-cols-[1fr_180px_auto] sm:items-end"><label>{t.search_site}<input defaultValue={q} name="q" maxLength={120}/></label><label>{t.status_label}<select name="status" defaultValue={status}><option value="all">{t.all_current_sites}</option><option value="active">{t.active}</option><option value="on_hold">{t.on_hold}</option><option value="completed">{t.completed}</option><option value="archived">{t.archived}</option></select></label><button className="button">{t.search}</button></form></section>
 <section className="panel grid gap-3"><h2>{t.sites} · {total}</h2>{!sites.length&&<p className="muted">{t.no_sites}</p>}{sites.map(s=>{
 const id=String(s._id),clientName=linked.find(c=>String(c._id)===String(s.clientId))?.name??(s.clientId?"—":t.internal_site);
 const edit=!s.archived&&hasPermission(ctx,"sites.update",id),archive=hasPermission(ctx,"sites.archive",id);
 return <article className="master-record" key={id}><div className="flex gap-2 flex-wrap items-start justify-between"><div className="min-w-0"><strong className="break-words">{s.name}</strong><p className="muted text-sm break-words">{s.location}</p></div><span className="state-chip" data-tone={s.archived||s.status==="on_hold"?"warning":"success"}>{s.archived?t.archived:t[s.status]}</span></div><div className="grid gap-2 sm:grid-cols-2 text-sm"><p className="break-words"><span className="muted">{t.client}: </span>{clientName}</p><p><span className="muted">{t.start_date}: </span>{dateLabel(s.startDate)}</p><p><span className="muted">{t.contract_value}: </span>{s.contractValuePaise==null?"—":money(s.contractValuePaise)}</p><p><span className="muted">{t.gst_applicable}: </span>{s.gstApplicable?t.yes:t.no}</p></div>{(edit||archive)&&<details className="master-details"><summary className="cursor-pointer text-brand font-semibold">{s.archived?t.restore_record:t.manage_record}</summary><div className="grid gap-4 mt-3">{edit&&<SiteForm key={s.revision} t={t} today={today} organizationId={organizationId} clients={options} canChooseClient={choose} site={{id,revision:s.revision,name:s.name,location:s.location,clientId:String(s.clientId??""),startDate:s.startDate,contractValuePaise:s.contractValuePaise??null,status:s.status,gstApplicable:s.gstApplicable,clientName}}/>}{archive&&<ArchiveForm t={t} organizationId={organizationId} id={id} revision={s.revision} archived={s.archived} kind="site"/>}</div></details>}</article>;})}<Pagination t={t} base="/workspace/sites" page={page} total={total} size={size} filters={{q,status}}/></section></div>;
}
