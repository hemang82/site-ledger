import {redirect} from "next/navigation";
import {requireTenant,hasPermission} from "@/modules/auth/session";
import {getMessages} from "@/lib/i18n";
import {Contractor,WorkerTrade} from "@/modules/labor/models";
import {standardTrades} from "@/modules/labor/policy";
import {safeSearch,searchPattern} from "@/modules/masters/policy";
import {pageNumber} from "@/modules/billing/read";
import {Pagination} from "./billing-records";
import {DirectoryForm,DirectoryStatusForm} from "./labor-forms";
export type DirectoryParams=Promise<{q?:string;status?:string;page?:string}>;
export async function LaborDirectory({kind,searchParams}:{kind:"trade"|"contractor";searchParams:DirectoryParams}){
 const [ctx,t,params]=await Promise.all([requireTenant(),getMessages(),searchParams]);
 if(!hasPermission(ctx,"workers.view"))redirect("/no-access");
 const org=ctx.organization._id,organizationId=String(org),page=pageNumber(params.page),size=20,q=safeSearch(params.q),archived=params.status==="archived",status=archived?"archived":"current";
 const trade=kind==="trade",title=trade?t.trades:t.contractors,add=trade?t.add_trade:t.add_contractor;
 const filter={organizationId:org,archived,...(q?{name:{$regex:searchPattern(q),$options:"i"}}:{})};
 const [records,total]=await (trade?Promise.all([WorkerTrade.find(filter).sort({name:1,_id:1}).skip((page-1)*size).limit(size).lean().then(rows=>rows.map(r=>({...r,phone:"",contactPerson:"",notes:""}))),WorkerTrade.countDocuments(filter)]):Promise.all([Contractor.find(filter).sort({name:1,_id:1}).skip((page-1)*size).limit(size).lean(),Contractor.countDocuments(filter)]));
 return <div className="grid gap-5"><div className="page-heading"><div><h1>{title}</h1><p className="muted">{trade?t.trades_desc:t.contractors_desc}</p></div></div>
 {trade&&<section className="panel grid gap-3"><h2>{t.standard_trades}</h2><div className="flex flex-wrap gap-2">{standardTrades.map(id=><span className="state-chip" key={id} data-tone="info">{t[`trade_${id}`]}</span>)}</div></section>}
 {hasPermission(ctx,"workers.create")&&<details className="panel master-details"><summary className="cursor-pointer font-semibold text-brand">{add}</summary><div className="mt-4"><DirectoryForm t={t} organizationId={organizationId} kind={kind}/></div></details>}
 <section className="panel"><form action={trade?"/workspace/trades":"/workspace/contractors"} className="grid gap-3 sm:grid-cols-[1fr_180px_auto] sm:items-end"><label>{t.search_name}<input name="q" defaultValue={q} maxLength={120}/></label><label>{t.status_label}<select name="status" defaultValue={status}><option value="current">{t.all_current}</option><option value="archived">{t.archived}</option></select></label><button className="button">{t.search}</button></form></section>
 <section className="panel grid gap-3"><h2>{trade?t.custom_trades:t.contractors} · {total}</h2><p className="muted text-sm">{t.directory_archive_note}</p>{!records.length&&<p className="muted">{t.no_directory_records}</p>}{records.map(r=>{
 const id=String(r._id),details={phone:r.phone,contactPerson:r.contactPerson,notes:r.notes};
 return <article className="master-record grid gap-2" key={id}><div className="flex justify-between gap-2 flex-wrap"><strong className="break-words min-w-0">{r.name}</strong><span className="state-chip" data-tone={r.archived?"warning":"success"}>{r.archived?t.archived:t.active}</span></div>{!trade&&<><p className="muted text-sm break-words">{[details.contactPerson,details.phone].filter(Boolean).join(" · ")}</p>{details.notes&&<p className="text-sm break-words whitespace-pre-wrap">{details.notes}</p>}</>}{hasPermission(ctx,"workers.update")&&<details className="master-details"><summary className="cursor-pointer font-semibold text-brand">{r.archived?t.restore_record:t.manage_record}</summary><div className="grid gap-4 mt-3">{!r.archived&&<DirectoryForm key={r.revision} t={t} organizationId={organizationId} kind={kind} record={{id,revision:r.revision,name:r.name,...details}}/>}<DirectoryStatusForm t={t} organizationId={organizationId} kind={kind} id={id} revision={r.revision} archived={r.archived}/></div></details>}</article>;
 })}<Pagination t={t} base={trade?"/workspace/trades":"/workspace/contractors"} page={page} size={size} total={total} filters={{q,status}}/></section></div>;
}
