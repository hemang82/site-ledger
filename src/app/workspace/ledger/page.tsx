import Link from "next/link";
import {randomUUID} from "node:crypto";
import {redirect} from "next/navigation";
import {Landmark,ArrowDownLeft,ArrowUpRight,History} from "lucide-react";
import {requireTenant,hasPermission} from "@/modules/auth/session";
import {getMessages} from "@/lib/i18n";
import {indiaToday,pageNumber} from "@/modules/billing/read";
import {canListLedger,canPostPayroll,canListPayroll} from "@/modules/finance/access";
import {accountOptions,bankStatementFilters,ledgerRead} from "@/modules/finance/read";
import {bankDirection} from "@/modules/finance/policy";
import {BankAccountPicker,BankEntryForm} from "@/components/bank-entry-form";
import {VoidEntryForm} from "@/components/finance-forms";
import {Pagination} from "@/components/billing-records";
import {exactMoney} from "@/modules/attendance/policy";

export default async function Ledger({searchParams}:{searchParams:Promise<Record<string,unknown>>}){
 const [ctx,t,params]=await Promise.all([requireTenant(),getMessages(),searchParams]);
 if(!canListLedger(ctx))redirect("/no-access");
 const accounts=await accountOptions(ctx);
 if(typeof params.account==="string"&&params.account&&!accounts.some(a=>a.id===params.account))redirect("/no-access");
 const choices=accounts.map(({id,name,active,balance,openingDate})=>({id,name,active,balance,openingDate}));
 const filters=bankStatementFilters(params,accounts),selected=accounts.find(a=>a.id===filters.account),page=pageNumber(params.page),size=25,today=indiaToday(),organizationId=String(ctx.organization._id);
 const canPost=hasPermission(ctx,"ledger.post"),canReverse=hasPermission(ctx,"ledger.reverse");
 const data=selected?await ledgerRead(ctx,filters,accounts,[],page,size):{rows:[],total:0,cashIn:"0",cashOut:"0"};
 const query={account:filters.account,from:filters.from,to:filters.to,q:filters.q};
 const accountName=(id:string)=>accounts.find(a=>a.id===id)?.name??"—";
 return <div className="grid gap-5">
  <div className="page-heading"><div><h1>{t.finance_ledger}</h1><p className="muted">{t.finance_bank_desc}</p></div><Link href="/workspace/accounts" className="button secondary"><Landmark size={18}/>{t.finance_accounts}</Link></div>
  {!selected?<section className="panel grid gap-3"><p>{t.finance_no_accounts}</p><Link href="/workspace/accounts" className="button justify-self-start">{t.finance_add_account}</Link></section>:<>
   <section className="panel bank-overview">
    <div className="bank-account-top"><BankAccountPicker key={selected.id} t={t} accounts={choices} selected={selected.id}/><div className="bank-current-balance"><span>{t.finance_balance}</span><strong>{exactMoney(selected.balance)}</strong></div></div>
    <div className="bank-total-grid">
     <div><span className="muted text-xs">{t.finance_bank_opening}</span><strong>{exactMoney(selected.openingBalancePaise)}</strong></div>
     <div><span className="muted text-xs">{t.finance_bank_total_in}</span><strong className="bank-positive">{exactMoney(selected.credit)}</strong></div>
     <div><span className="muted text-xs">{t.finance_bank_total_out}</span><strong className="bank-negative">{exactMoney(selected.debit)}</strong></div>
    </div>
   </section>
   {canPost&&selected.active&&<section className="panel grid gap-3"><h2>{t.finance_add_entry}</h2><BankEntryForm key={selected.id} t={t} organizationId={organizationId} today={today} accounts={choices} selected={selected.id} creationKey={randomUUID()}/></section>}
   {!selected.active&&<p className="panel muted text-sm">{t.finance_bank_inactive}</p>}
   <section className="panel grid gap-3">
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="flex gap-2 items-center"><History size={19}/>{t.finance_bank_history} · {data.total}</h2>{hasPermission(ctx,"reports.view")&&hasPermission(ctx,"reports.export")&&<a className="button secondary" href={"/api/finance/export?"+new URLSearchParams(query)}>{t.finance_export}</a>}</div>
    <form action="/workspace/ledger" className="grid gap-2 sm:grid-cols-2 xl:grid-cols-[1fr_1fr_1.5fr_auto] items-end">
     <input type="hidden" name="account" value={selected.id}/>
     <label>{t.finance_from_date}<input type="date" name="from" max={today} defaultValue={filters.from}/></label><label>{t.finance_to_date}<input type="date" name="to" max={today} defaultValue={filters.to}/></label>
     <label>{t.search}<input name="q" maxLength={120} defaultValue={filters.q} placeholder={t.finance_bank_search}/></label>
     <div className="flex gap-2 flex-wrap"><button className="button secondary">{t.search}</button>{(filters.from||filters.to||filters.q)&&<Link className="button secondary" href={"/workspace/ledger?account="+selected.id}>{t.finance_clear}</Link>}</div>
    </form>
    {(filters.from||filters.to||filters.q)&&<div className="flex gap-4 flex-wrap text-sm muted"><span>{t.finance_bank_filtered_in}: <strong className="bank-positive">{exactMoney(data.cashIn)}</strong></span><span>{t.finance_bank_filtered_out}: <strong className="bank-negative">{exactMoney(data.cashOut)}</strong></span></div>}
    {!data.rows.length&&<p className="muted">{t.finance_no_entries}</p>}
    {!!data.rows.length&&<div className="bank-record-heading" aria-hidden="true"><span>{t.finance_date}</span><span>{t.finance_bank_details}</span><span>{t.finance_in}</span><span>{t.finance_out}</span><span>{t.finance_running}</span></div>}
    {data.rows.map(e=>{
     const direction=bankDirection(e,selected.id),linked=e.source==="worker",cancel=canReverse&&e.status==="posted"&&(!linked||canListPayroll(ctx)&&hasPermission(ctx,"payroll.post")),edit=canPost&&e.status==="posted"&&e.kind!=="transfer"&&(!linked||canPostPayroll(ctx));
     return <article key={e.id} className="bank-record">
      <div className="bank-record-date"><span className="muted text-xs bank-mobile-label">{t.finance_date}</span><span className="tabular-nums">{e.date}</span></div>
      <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><span className={"bank-direction "+(direction==="in"?"bank-positive":"bank-negative")}>{direction==="in"?<ArrowDownLeft size={15}/>:<ArrowUpRight size={15}/>} {direction==="in"?t.finance_in:t.finance_out}</span>{e.status==="void"&&<span className="state-chip" data-tone="warning">{t.finance_status_void}</span>}{linked&&<span className="state-chip">{t.finance_linked}</span>}</div>
       {e.kind==="transfer"&&<p className="muted text-xs break-words">{t.finance_transfer} · {accountName(e.accountId)} → {accountName(e.toAccountId)}</p>}
       {(e.party||e.note||e.reference||e.voidReason)&&<p className="text-sm break-words whitespace-pre-wrap">{[e.party,e.note,e.reference,e.voidReason].filter(Boolean).join(" · ")}</p>}
      </div>
      {(["in","out"] as const).map(k=><div key={k} className={"bank-record-money "+(k==="in"?"bank-positive":"bank-negative")}><span className="muted text-xs bank-mobile-label">{k==="in"?t.finance_in:t.finance_out}</span><strong className={e.status==="void"?"line-through muted":""}>{direction===k?exactMoney(e.amountPaise):"—"}</strong></div>)}
      <div className="bank-record-money"><span className="muted text-xs bank-mobile-label">{t.finance_running}</span><strong>{e.runningBalance===undefined?"—":exactMoney(e.runningBalance)}</strong></div>
      {(edit||cancel)&&<details className="master-details bank-record-actions"><summary className="cursor-pointer font-semibold text-brand">{t.manage_record}</summary><div className="mt-3 grid gap-4">
       {edit&&e.kind!=="transfer"&&<BankEntryForm key={e.revision} t={t} organizationId={organizationId} today={today} selected={selected.id} accounts={choices} creationKey={e.creationKey} entry={{id:e.id,revision:e.revision,creationKey:e.creationKey,kind:e.kind,accountId:e.accountId,amountPaise:e.amountPaise,date:e.date,note:e.note,source:e.source}}/>}
       {cancel&&<VoidEntryForm key={"void"+e.revision} t={t} organizationId={organizationId} entry={{id:e.id,revision:e.revision}}/>}
      </div></details>}
     </article>;
    })}
    <Pagination t={t} base="/workspace/ledger" page={page} size={size} total={data.total} filters={query}/>
   </section>
  </>}
 </div>;
}
