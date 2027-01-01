import Link from "next/link";
import {redirect} from "next/navigation";
import {Banknote,Landmark,Smartphone} from "lucide-react";
import {requireTenant,hasPermission} from "@/modules/auth/session";
import {getMessages} from "@/lib/i18n";
import {indiaToday} from "@/modules/billing/read";
import {canListAccounts,canListLedger,financeAnchor} from "@/modules/finance/access";
import {accountOptions,financeSites} from "@/modules/finance/read";
import {AccountForm,ActiveForm} from "@/components/finance-forms";
import {exactMoney} from "@/modules/attendance/policy";
export default async function Accounts(){
 const [ctx,t]=await Promise.all([requireTenant(),getMessages()]);
 if(!canListAccounts(ctx))redirect("/no-access");
 const [accounts,sites]=await Promise.all([accountOptions(ctx),financeSites(ctx)]);
 const organizationId=String(ctx.organization._id),today=indiaToday(),allowGlobal=hasPermission(ctx,"accounts.manage"),canManage=hasPermission(ctx,"accounts.manage",financeAnchor(ctx)),manageSites=sites.filter(s=>hasPermission(ctx,"accounts.manage",s.id));
 return <div className="grid gap-5"><div className="page-heading"><div><h1>{t.finance_accounts}</h1><p className="muted">{t.finance_accounts_desc}</p></div>{canListLedger(ctx)&&<Link className="button secondary" href="/workspace/ledger">{t.finance_ledger}</Link>}</div>
 <section className="panel"><p className="muted">{t.finance_total_balance}</p><strong className="text-3xl tabular-nums break-all">{exactMoney(accounts.reduce((sum,a)=>sum+BigInt(a.balance),BigInt(0)))}</strong><p className="muted text-sm mt-2">{t.finance_account_note}</p></section>
 {canManage&&<details className="panel master-details" open={!accounts.length}><summary className="cursor-pointer font-semibold text-brand">{t.finance_add_account}</summary><div className="mt-4"><AccountForm t={t} organizationId={organizationId} today={today} sites={manageSites.filter(s=>!s.archived)} allowGlobal={allowGlobal}/></div></details>}
 {!accounts.length&&<p className="panel muted">{t.finance_no_accounts}</p>}
 <section className="grid gap-4 lg:grid-cols-2">{accounts.map(a=>{const Icon=a.type==="bank"?Landmark:a.type==="cash"?Banknote:Smartphone;return <article className="panel grid gap-4 min-w-0" key={a.id}>
 <div className="flex items-start gap-3"><span className="metric-icon"><Icon size={22}/></span><div className="flex-1 min-w-0"><h2 className="break-words">{a.name}</h2><p className="muted text-sm">{t[`finance_${a.type}`]} · {sites.find(s=>s.id===a.siteId)?.name??t.finance_company_wide}{a.last4?" · •••• "+a.last4:""}</p></div><span className="state-chip" data-tone={a.active?"success":"warning"}>{a.active?t.active:t.inactive}</span></div>
 <div><p className="muted text-sm">{t.finance_balance}</p><strong className="text-2xl tabular-nums break-all">{exactMoney(a.balance)}</strong></div>
 <dl className="grid grid-cols-2 gap-3 text-sm">{[{label:t.finance_opening,value:exactMoney(a.openingBalancePaise)},{label:t.finance_opening_date,value:a.openingDate},{label:t.finance_credit,value:exactMoney(a.credit)},{label:t.finance_debit,value:exactMoney(a.debit)}].map(r=><div key={r.label}><dt className="muted">{r.label}</dt><dd className="font-semibold break-all">{r.value}</dd></div>)}</dl>
 {canListLedger(ctx)&&<Link className="button secondary justify-self-start" href={"/workspace/ledger?account="+a.id}>{t.finance_ledger}</Link>}
 {hasPermission(ctx,"accounts.manage",a.siteId||undefined)&&<details className="master-details"><summary className="cursor-pointer font-semibold text-brand">{t.manage_record}</summary><div className="grid gap-4 mt-3"><AccountForm key={a.revision} t={t} organizationId={organizationId} today={today} account={a} sites={manageSites} allowGlobal={allowGlobal}/><ActiveForm t={t} organizationId={organizationId} id={a.id} revision={a.revision} active={a.active} kind="account"/></div></details>}</article>;})}</section></div>;
}
