import Link from "next/link";
import {randomUUID} from "node:crypto";
import {redirect} from "next/navigation";
import {requireTenant,hasPermission} from "@/modules/auth/session";
import {getMessages} from "@/lib/i18n";
import {indiaToday,pageNumber} from "@/modules/billing/read";
import {canListLedger,canPostPayroll,canListPayroll,financeAnchor} from "@/modules/finance/access";
import {accountOptions,financeSites,categoryOptions,ledgerFilters,ledgerRead} from "@/modules/finance/read";
import {categoryName,categoryChoices} from "@/modules/finance/labels";
import {entryKinds} from "@/modules/finance/policy";
import {EntryForm,VoidEntryForm} from "@/components/finance-forms";
import {Pagination} from "@/components/billing-records";
import {exactMoney} from "@/modules/attendance/policy";
export default async function Ledger({searchParams}:{searchParams:Promise<Record<string,unknown>>}){
 const [ctx,t,params]=await Promise.all([requireTenant(),getMessages(),searchParams]);
 if(!canListLedger(ctx))redirect("/no-access");
 const [accounts,sites,categories]=await Promise.all([accountOptions(ctx),financeSites(ctx),categoryOptions(ctx)]);
 const filters=ledgerFilters(params,accounts,sites,categories),page=pageNumber(params.page),size=25,today=indiaToday(),organizationId=String(ctx.organization._id);
 const data=await ledgerRead(ctx,filters,accounts,categories,page,size),allowGlobal=hasPermission(ctx,"ledger.post"),canPost=hasPermission(ctx,"ledger.post",financeAnchor(ctx));
 const writeSites=sites.filter(s=>hasPermission(ctx,"ledger.post",s.id)),writeAccounts=accounts.filter(a=>hasPermission(ctx,"ledger.post",a.siteId||undefined));
 const accountName=(id:string)=>accounts.find(a=>a.id===id)?.name??"—";
 const categoryList=[...categoryChoices(t,categories,"in"),...categoryChoices(t,categories,"out"),...categories.filter(c=>!c.active).map(c=>({id:c.id,name:c.name+" ("+t.inactive+")"}))];
 const selected=accounts.find(a=>a.id===filters.account);
 return <div className="grid gap-5"><div className="page-heading"><div><h1>{t.finance_ledger}</h1><p className="muted">{t.finance_ledger_desc}</p></div><div className="flex flex-wrap gap-2"><Link href="/workspace/accounts" className="button secondary">{t.finance_accounts}</Link>{allowGlobal&&<Link href="/workspace/financial-categories" className="button secondary">{t.finance_categories}</Link>}</div></div>
 <div className="grid gap-3 sm:grid-cols-3">{[{label:t.finance_in,value:data.cashIn,tone:"success"},{label:t.finance_out,value:data.cashOut,tone:"danger"},{label:t.finance_net,value:String(BigInt(data.cashIn)-BigInt(data.cashOut)),tone:"info"}].map(m=><div className="panel hajari-metric" key={m.label}><span className="muted text-sm">{m.label}</span><strong className="tabular-nums break-all" data-tone={m.tone}>{exactMoney(m.value)}</strong></div>)}</div>
 {selected&&<div className="panel"><p className="muted">{selected.name} · {t.finance_balance}</p><strong className="text-2xl tabular-nums">{exactMoney(selected.balance)}</strong></div>}
 <p className="muted text-sm">{t.finance_transfer_note}{!hasPermission(ctx,"ledger.view")?" "+t.finance_scope_note:""}</p>
 {canPost&&<section className="panel">{writeAccounts.some(a=>a.active)?<details className="master-details"><summary className="cursor-pointer font-semibold text-brand">{t.finance_add_entry}</summary><div className="mt-4"><EntryForm t={t} organizationId={organizationId} today={today} accounts={writeAccounts} sites={writeSites.filter(s=>!s.archived)} categories={categories} creationKey={randomUUID()} defaultAccount={filters.account} defaultSite={selected?.siteId||undefined} allowGlobal={allowGlobal}/></div></details>:<Link href="/workspace/accounts" className="text-brand">{t.finance_no_accounts}</Link>}</section>}
 <section className="panel grid gap-3"><form className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4 items-end" action="/workspace/ledger">
 <label>{t.finance_search}<input name="q" defaultValue={filters.q} maxLength={120}/></label>
 <label>{t.finance_account}<select name="account" defaultValue={filters.account}><option value="">{t.finance_all}</option>{accounts.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
 <label>{t.finance_site}<select name="site" defaultValue={filters.site}><option value="">{t.finance_all}</option>{hasPermission(ctx,"ledger.view")&&<option value="company">{t.finance_company_wide}</option>}{sites.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
 <label>{t.status_label}<select name="status" defaultValue={filters.status}><option value="posted">{t.finance_status_posted}</option><option value="void">{t.finance_status_void}</option><option value="all">{t.finance_all}</option></select></label>
 <label>{t.finance_payment_type}<select name="kind" defaultValue={filters.kind}><option value="">{t.finance_all}</option>{entryKinds.map(k=><option value={k} key={k}>{t[`finance_${k}`]}</option>)}</select></label>
 <label>{t.finance_category}<select name="category" defaultValue={filters.category}><option value="">{t.finance_all}</option>{categoryList.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
 <label>{t.finance_source}<select name="source" defaultValue={filters.source}><option value="">{t.finance_all}</option><option value="manual">{t.finance_manual}</option><option value="worker">{t.finance_linked}</option></select></label>
 <label>{t.finance_from_date}<input type="date" name="from" max={today} defaultValue={filters.from}/></label>
 <label>{t.finance_to_date}<input type="date" name="to" max={today} defaultValue={filters.to}/></label>
 <div className="flex flex-wrap gap-2"><button className="button">{t.search}</button><Link className="button secondary" href="/workspace/ledger">{t.finance_clear}</Link></div></form></section>
 <section className="panel grid gap-3"><div className="flex flex-wrap justify-between gap-2 items-center"><h2>{t.finance_ledger} · {data.total}</h2>{hasPermission(ctx,"reports.view",financeAnchor(ctx))&&hasPermission(ctx,"reports.export",financeAnchor(ctx))&&<a className="button secondary" href={"/api/finance/export?"+new URLSearchParams(filters)}>{t.finance_export}</a>}</div>{!data.rows.length&&<p className="muted">{t.finance_no_entries}</p>}
 {data.rows.map(e=>{const scope=e.siteId||undefined,linked=e.source==="worker",edit=e.status==="posted"&&hasPermission(ctx,"ledger.post",scope)&&(!linked||canPostPayroll(ctx)),cancel=e.status==="posted"&&hasPermission(ctx,"ledger.reverse",scope)&&(!linked||canListPayroll(ctx)&&hasPermission(ctx,"payroll.post"));return <article key={e.id} className="master-record">
 <div className="flex flex-wrap items-start justify-between gap-2"><div><div className="flex flex-wrap items-center gap-2"><strong className="text-lg tabular-nums" data-tone={e.kind==="in"?"success":e.kind==="out"?"danger":"info"}>{exactMoney(e.amountPaise)}</strong><span className="state-chip" data-tone={e.status==="void"?"warning":"success"}>{e.status==="void"?t.finance_status_void:t.finance_status_posted}</span></div><p className="muted text-sm">{t[`finance_${e.kind}`]} · {e.date} · {linked?t.finance_linked:t.finance_manual}</p></div>{e.runningBalance!==undefined&&<div><p className="muted text-sm">{t.finance_running}</p><strong>{exactMoney(e.runningBalance)}</strong></div>}</div>
 <p className="text-sm break-words"><strong>{accountName(e.accountId)}{e.toAccountId?" → "+accountName(e.toAccountId):""}</strong> · {sites.find(s=>s.id===e.siteId)?.name??t.finance_company_wide}{e.category?" · "+categoryName(t,categories,e.category):""}</p>
 {e.party&&<p className="text-sm break-words">{e.party}{e.paymentType?" · "+t[`finance_${e.paymentType}`]:""}{e.workerId&&<Link className="text-brand ml-2" href={"/workspace/payroll?worker="+e.workerId}>{t.finance_payroll}</Link>}</p>}
 {(e.reference||e.note||e.voidReason)&&<p className="muted text-sm break-words whitespace-pre-wrap">{[e.reference,e.note,e.voidReason].filter(Boolean).join(" · ")}</p>}
 {(edit||cancel)&&<details className="master-details"><summary className="cursor-pointer font-semibold text-brand">{t.manage_record}</summary><div className="grid gap-4 mt-3">{edit&&<EntryForm key={e.revision} t={t} organizationId={organizationId} today={today} accounts={writeAccounts} sites={writeSites} categories={categories} entry={e} creationKey={e.creationKey} allowGlobal={allowGlobal}/>} {cancel&&<VoidEntryForm key={"void"+e.revision} t={t} organizationId={organizationId} entry={e}/>}</div></details>}</article>;})}
 <Pagination t={t} base="/workspace/ledger" page={page} size={size} total={data.total} filters={filters}/></section></div>;
}
