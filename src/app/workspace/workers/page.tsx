import {canListPayroll} from "@/modules/finance/access";
import {randomUUID} from "node:crypto";
import {redirect} from "next/navigation";
import Link from "next/link";
import {requireTenant,hasPermission} from "@/modules/auth/session";
import {getMessages} from "@/lib/i18n";
import {Site} from "@/modules/masters/models";
import {safeSearch,searchPattern,dateLabel} from "@/modules/masters/policy";
import {Worker,WorkerTrade,Contractor} from "@/modules/labor/models";
import {canListWorkers,workerScope,workerSiteScope} from "@/modules/labor/access";
import {tradeKeyOf,standardTrades,tradeChoice} from "@/modules/labor/policy";
import {pageNumber,indiaToday} from "@/modules/billing/read";
import {money} from "@/modules/billing/policy";
import {Pagination} from "@/components/billing-records";
import {WorkerForm,WorkerStatusForm} from "@/components/labor-forms";
export default async function Workers({searchParams}:{searchParams:Promise<{q?:string;status?:string;site?:string;trade?:string;page?:string;new?:string}>}){
 const [ctx,t,params]=await Promise.all([requireTenant(),getMessages(),searchParams]);
 if(!canListWorkers(ctx))redirect("/no-access");
 const org=ctx.organization._id,organizationId=String(org),page=pageNumber(params.page),size=20,q=safeSearch(params.q),today=indiaToday(),all=hasPermission(ctx,"workers.view");
 const [siteDocs,customTrades]=await Promise.all([Site.find(workerSiteScope(ctx)).select("name archived").sort({name:1}).lean(),WorkerTrade.find({organizationId:org}).select("name archived").sort({name:1}).lean()]);
 const sites=siteDocs.map(s=>({id:String(s._id),name:s.name,archived:s.archived}));
 const trades=customTrades.map(c=>({id:String(c._id),name:c.name,archived:c.archived}));
 const site=typeof params.site==="string"&&sites.some(s=>s.id===params.site)?params.site:"";
 const trade=tradeChoice.safeParse(params.trade).success&&typeof params.trade==="string"&&(standardTrades.some(x=>x===params.trade)||trades.some(x=>x.id===params.trade))?params.trade:"";
 const status=params.status==="inactive"||params.status==="all"?params.status:"active";
 const filter={$and:[workerScope(ctx),...(site?[{siteId:site}]:[]),...(status!=="all"?[{active:status==="active"}]:[]),...(trade?[standardTrades.some(x=>x===trade)?{tradeCode:trade as typeof standardTrades[number]}:{tradeId:trade}]:[]),...(q?[{$or:[{name:{$regex:searchPattern(q),$options:"i"}},{phone:{$regex:searchPattern(q)}}]}]:[])]};
 const [workers,total]=await Promise.all([Worker.find(filter).sort({name:1,_id:1}).skip((page-1)*size).limit(size).lean(),Worker.countDocuments(filter)]);
 const linked=await Contractor.find({organizationId:org,_id:{$in:workers.map(w=>w.contractorId).filter(Boolean)}}).select("name archived").lean();
 const available=all?await Contractor.find({organizationId:org,archived:false}).select("name archived").sort({name:1}).lean():[];
 const contractors=[...available,...linked.filter(c=>!available.some(a=>String(a._id)===String(c._id)))].map(c=>({id:String(c._id),name:c.name,archived:c.archived}));
 const createSites=sites.filter(s=>!s.archived&&hasPermission(ctx,"workers.create",s.id));
 const canCreate=hasPermission(ctx,"workers.create",ctx.membership.siteAccess==="assigned"?String(ctx.membership.assignedSiteIds[0]??""):undefined);
 return <div className="grid gap-5">
 <div className="page-heading"><div><h1>{t.workers}</h1><p className="muted">{t.workers_desc}</p></div>{all&&<div className="flex flex-wrap gap-2"><Link className="button secondary" href="/workspace/trades">{t.trades}</Link><Link className="button secondary" href="/workspace/contractors">{t.contractors}</Link></div>}</div>
 {canCreate&&(createSites.length?<details id="add-worker" open={params.new==="1"} className="panel master-details"><summary className="cursor-pointer font-semibold text-brand">{t.add_worker}</summary><div className="mt-4"><WorkerForm t={t} organizationId={organizationId} creationKey={randomUUID()} sites={createSites} trades={trades} contractors={contractors} chooseContractor={all} today={today} initialSite={site} initialTrade={trade}/></div></details>:<p className="panel muted">{t.worker_site_required}</p>)}
 <section className="panel"><form action="/workspace/workers" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[1fr_1fr_1fr_140px_auto] items-end">
 <label>{t.search_workers}<input name="q" defaultValue={q} maxLength={120}/></label>
 <label>{t.default_site}<select name="site" defaultValue={site}><option value="">{t.all_site_scope}</option>{sites.map(s=><option key={s.id} value={s.id}>{s.name}{s.archived?" ("+t.archived+")":""}</option>)}</select></label>
 <label>{t.trade}<select name="trade" defaultValue={trade}><option value="">{t.all_trades}</option>{standardTrades.map(id=><option key={id} value={id}>{t[`trade_${id}`]}</option>)}{trades.map(c=><option key={c.id} value={c.id}>{c.name}{c.archived?" ("+t.archived+")":""}</option>)}</select></label>
 <label>{t.status_label}<select name="status" defaultValue={status}><option value="active">{t.active}</option><option value="inactive">{t.inactive}</option><option value="all">{t.all_workers}</option></select></label><button className="button">{t.search}</button></form></section>
 <section className="panel grid gap-3"><h2>{t.workers} · {total}</h2>{!workers.length&&<p className="muted">{t.no_workers}</p>}
 {workers.map(w=>{
 const id=String(w._id),siteId=String(w.siteId),tradeKey=tradeKeyOf(w),contractorId=String(w.contractorId??""),contractorName=contractors.find(c=>c.id===contractorId)?.name??"";
 const siteName=sites.find(s=>s.id===siteId)?.name??"—",tradeName=w.tradeCode==="custom"?trades.find(x=>x.id===tradeKey)?.name??"—":t[`trade_${w.tradeCode}`];
 const edit=hasPermission(ctx,"workers.update",siteId),editSites=sites.filter(s=>hasPermission(ctx,"workers.update",s.id));
 return <article key={id} className="master-record"><div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0"><strong className="break-words">{w.name}</strong><p className="muted text-sm break-words">{tradeName} · {siteName}{w.phone?" · "+w.phone:""}</p></div><span className="state-chip" data-tone={w.active?"success":"warning"}>{w.active?t.active:t.inactive}</span></div>
 <dl className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-sm"><div><dt className="muted">{t.daily_wage}</dt><dd className="font-semibold tabular-nums">{money(w.dailyRatePaise)}</dd></div><div><dt className="muted">{t.overtime_rate}</dt><dd className="font-semibold tabular-nums">{money(w.otRatePaise)}</dd></div><div><dt className="muted">{w.openingBalancePaise<0?t.opening_advance:t.opening_payable}</dt><dd className="font-semibold tabular-nums">{money(Math.abs(w.openingBalancePaise))}</dd></div><div><dt className="muted">{t.joining_date}</dt><dd>{dateLabel(w.joinedOn)}</dd></div></dl>
 {contractorName&&<p className="muted text-sm break-words">{t.contractor_optional}: {contractorName}</p>}{w.notes&&<p className="text-sm whitespace-pre-wrap break-words">{w.notes}</p>}
 {canListPayroll(ctx)&&<Link className="button secondary justify-self-start" href={"/workspace/payroll?worker="+id}>{t.finance_payroll}</Link>}{edit&&<details className="master-details"><summary className="cursor-pointer font-semibold text-brand">{t.manage_record}</summary><div className="grid gap-4 mt-3"><WorkerForm key={w.revision} t={t} organizationId={organizationId} creationKey={w.creationKey} worker={{id,creationKey:w.creationKey,revision:w.revision,name:w.name,phone:w.phone,siteId,trade:tradeKey,contractorId,contractorName,dailyRatePaise:w.dailyRatePaise,otRatePaise:w.otRatePaise,openingBalancePaise:w.openingBalancePaise,joinedOn:w.joinedOn,notes:w.notes}} sites={editSites} trades={trades} contractors={contractors} chooseContractor={all} today={today}/><WorkerStatusForm t={t} organizationId={organizationId} id={id} revision={w.revision} siteId={siteId} active={w.active}/></div></details>}</article>;
 })}<Pagination t={t} base="/workspace/workers" page={page} size={size} total={total} filters={{q,status,site,trade}}/></section></div>;
}
