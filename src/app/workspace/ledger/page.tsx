import Link from "next/link";
import {randomUUID} from "node:crypto";
import {redirect} from "next/navigation";
import {Landmark,History,Download,Printer,Plus} from "lucide-react";
import {requireTenant,hasPermission} from "@/modules/auth/session";
import {User} from "@/modules/auth/models";
import {getMessages} from "@/lib/i18n";
import {indiaToday,pageNumber} from "@/modules/billing/read";
import {canListLedger} from "@/modules/finance/access";
import {accountOptions,bankStatementFilters,ledgerRead,statementSummary} from "@/modules/finance/read";
import {bankDirection} from "@/modules/finance/policy";
import {statementPeriods} from "@/modules/finance/statement-period";
import {BankAccountPicker,BankEntryForm} from "@/components/bank-entry-form";
import {LedgerDetail} from "@/components/ledger-detail";
import {VoidEntryForm} from "@/components/finance-forms";
import {Pagination} from "@/components/billing-records";
import {exactMoney} from "@/modules/attendance/policy";
import {dateLabel} from "@/modules/masters/policy";

export default async function Ledger({searchParams}:{searchParams:Promise<Record<string,unknown>>}){
 const [ctx,t,params]=await Promise.all([requireTenant(),getMessages(),searchParams]);
 if(!canListLedger(ctx))redirect("/no-access");
 const accounts=await accountOptions(ctx);
 if(typeof params.account==="string"&&params.account&&!accounts.some(a=>a.id===params.account))redirect("/no-access");
 const choices=accounts.map(({id,name,active,balance,openingDate})=>({id,name,active,balance,openingDate}));
 const filters=bankStatementFilters(params,accounts),selected=accounts.find(a=>a.id===filters.account),page=pageNumber(params.page),size=25,today=indiaToday(),organizationId=String(ctx.organization._id);
 const canPost=hasPermission(ctx,"ledger.post"),canReverse=hasPermission(ctx,"ledger.reverse"),canExport=hasPermission(ctx,"reports.view")&&hasPermission(ctx,"reports.export");
 const [data,period]=selected?await Promise.all([ledgerRead(ctx,filters,accounts,[],page,size),statementSummary(ctx,selected,filters.from,filters.to)]):[{rows:[],total:0,cashIn:"0",cashOut:"0"},{opening:"0",closing:"0"}];
 const actors=await User.find({_id:{$in:data.rows.map(e=>e.createdBy).filter(Boolean)}}).select("name").lean();
 const query={account:filters.account,from:filters.from,to:filters.to,q:filters.q,kind:filters.kind};
 const exportUrl=(format:string)=>"/api/finance/export?"+new URLSearchParams({...query,format});
 const presets=statementPeriods(today);
 return <div className="grid gap-5">
  <div className="page-heading"><div><h1>{t.finance_ledger}</h1><p className="muted">{t.finance_bank_desc}</p></div><Link href="/workspace/accounts" className="button secondary"><Landmark size={18}/>{t.finance_accounts}</Link></div>
  {!selected?<section className="panel grid gap-3"><p>{t.finance_no_accounts}</p><Link href="/workspace/accounts" className="button justify-self-start">{t.finance_add_account}</Link></section>:<>
   <section className="panel bank-overview">
    <div className="bank-account-top"><BankAccountPicker key={selected.id} t={t} accounts={choices} selected={selected.id}/><div className="bank-current-balance"><span>{t.finance_balance}</span><strong>{exactMoney(selected.balance)}</strong></div></div>
    <div className="bank-total-grid">
     <div><span className="muted text-xs">{t.finance_bank_opening} · {dateLabel(selected.openingDate)}</span><strong>{exactMoney(selected.openingBalancePaise)}</strong></div>
     <div><span className="muted text-xs">{t.finance_bank_total_in}</span><strong className="bank-positive">{exactMoney(selected.credit)}</strong></div>
     <div><span className="muted text-xs">{t.finance_bank_total_out}</span><strong className="bank-negative">{exactMoney(selected.debit)}</strong></div>
    </div>
   </section>
   {canPost&&selected.active&&<details className="panel erp-new-entry" open><summary><Plus size={20}/><strong>{t.finance_new_transaction}</strong></summary><div className="mt-4"><BankEntryForm key={selected.id} t={t} organizationId={organizationId} today={today} accounts={choices} selected={selected.id} creationKey={randomUUID()}/></div></details>}
   {!selected.active&&<p className="panel muted text-sm">{t.finance_bank_inactive}</p>}
   <section className="panel grid gap-3">
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="flex gap-2 items-center"><History size={19}/>{t.finance_bank_history} · {data.total}</h2>{canExport&&<div className="flex flex-wrap gap-2"><a className="button secondary" href={exportUrl("xlsx")}><Download size={16}/>{t.finance_export_excel}</a><a className="button secondary" href={exportUrl("csv")}>{t.finance_export}</a><a className="button secondary" target="_blank" rel="noopener" href={exportUrl("print")}><Printer size={16}/>{t.finance_print_pdf}</a></div>}</div>
    <nav className="hajari-trade-nav" aria-label={t.finance_period}>{([{key:"today",label:t.finance_today},{key:"month",label:t.finance_month},{key:"financial",label:t.finance_financial_year},{key:"previous",label:t.finance_previous_year},{key:"calendar",label:t.finance_calendar_year},{key:"all",label:t.finance_all_dates}] as const).map(p=><Link key={p.key} className="hajari-trade-chip" aria-current={filters.from===presets[p.key].from&&filters.to===presets[p.key].to?"page":undefined} href={"/workspace/ledger?"+new URLSearchParams({...query,...presets[p.key]})}>{p.label}</Link>)}</nav>
    <form action="/workspace/ledger" className="grid gap-2 sm:grid-cols-2 xl:grid-cols-[1fr_1fr_1.5fr_1fr_auto] items-end">
     <input type="hidden" name="account" value={selected.id}/>
     <label>{t.finance_from_date}<input type="date" name="from" max={today} defaultValue={filters.from}/></label><label>{t.finance_to_date}<input type="date" name="to" max={today} defaultValue={filters.to}/></label>
     <label>{t.search}<input name="q" maxLength={120} defaultValue={filters.q} placeholder={t.finance_bank_search}/></label>
     <label>{t.finance_payment_type}<select name="kind" defaultValue={filters.kind}><option value="">{t.finance_all_types}</option><option value="in">{t.finance_in}</option><option value="out">{t.finance_out}</option></select></label>
     <div className="flex gap-2 flex-wrap"><button className="button secondary">{t.search}</button>{(filters.from||filters.to||filters.q||filters.kind)&&<Link className="button secondary" href={"/workspace/ledger?account="+selected.id}>{t.finance_clear}</Link>}</div>
    </form>
    <div className="erp-period-grid">{[{label:t.finance_period_opening,value:period.opening},{label:t.finance_bank_filtered_in,value:data.cashIn,tone:"bank-positive"},{label:t.finance_bank_filtered_out,value:data.cashOut,tone:"bank-negative"},{label:t.finance_period_closing,value:period.closing}].map(m=><div key={m.label}><span>{m.label}</span><strong className={m.tone??""}>{exactMoney(m.value)}</strong></div>)}</div>
    {(filters.kind||filters.q)&&<p className="muted text-xs">{t.finance_period_note}</p>}
    {!data.rows.length?<p className="muted">{t.finance_no_entries}</p>:<div className="erp-ledger">
      <div className="erp-ledger-heading"><span>{t.finance_title}</span><span>{t.finance_in}</span><span>{t.finance_out}</span><span>{t.finance_running}</span></div>
      {data.rows.map((e,i)=>{
       const direction=bankDirection(e,selected.id),linked=e.source==="worker",cancel=canReverse&&e.status==="posted"&&!linked,edit=canPost&&e.status==="posted"&&e.kind!=="transfer"&&!linked;
       const title=e.title||e.party||e.reference||(e.kind==="transfer"?t.finance_transfer:direction==="in"?t.finance_in:t.finance_out);
       return <div key={e.id}>{(i===0||data.rows[i-1].date!==e.date)&&<div className="erp-date">{dateLabel(e.date)}</div>}
        <LedgerDetail t={t} entry={e} title={title} account={selected.name} actor={actors.find(a=>String(a._id)===e.createdBy)?.name??""} direction={direction}>
          {linked&&<p className="muted text-xs">{t.finance_legacy_locked}</p>}
          {edit&&e.kind!=="transfer"&&<details className="master-details"><summary className="text-brand">{t.manage_record}</summary><div className="mt-3"><BankEntryForm key={e.revision} t={t} organizationId={organizationId} today={today} selected={selected.id} accounts={choices} creationKey={e.creationKey} entry={{id:e.id,revision:e.revision,creationKey:e.creationKey,kind:e.kind,accountId:e.accountId,amountPaise:e.amountPaise,date:e.date,title,note:e.note,source:e.source}}/></div></details>}
          {cancel&&<details className="master-details"><summary className="text-brand">{t.finance_void}</summary><VoidEntryForm key={"void"+e.revision} t={t} organizationId={organizationId} entry={{id:e.id,revision:e.revision}}/></details>}
         </LedgerDetail>
       </div>;
      })}
    </div>}
    <Pagination t={t} base="/workspace/ledger" page={page} size={size} total={data.total} filters={query}/>
   </section>
  </>}
 </div>;
}
