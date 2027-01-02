"use client";
import {useActionState,useState,useTransition} from "react";
import {useRouter} from "next/navigation";
import {ArrowDownLeft,ArrowUpRight} from "lucide-react";
import {saveBankEntry} from "@/modules/finance/actions";
import {exactMoney,decimalMoney} from "@/modules/attendance/policy";
import {FinanceFeedback} from "./finance-forms";
import type {AccountOption,EntryValues} from "@/modules/finance/read";
import type en from "@/messages/en.json";

type T=typeof en;
export type BankChoice=Pick<AccountOption,"id"|"name"|"active"|"balance"|"openingDate">;
type EditableEntry=Pick<EntryValues,"id"|"revision"|"creationKey"|"accountId"|"amountPaise"|"date"|"note"|"title"|"source">&{kind:"in"|"out"};
function requestKey(){
 const b=crypto.getRandomValues(new Uint8Array(16));b[6]=(b[6]&15)|64;b[8]=(b[8]&63)|128;
 const h=Array.from(b,x=>x.toString(16).padStart(2,"0")).join("");
 return [h.slice(0,8),h.slice(8,12),h.slice(12,16),h.slice(16,20),h.slice(20)].join("-");
}
export function BankAccountPicker({t,accounts,selected}:{t:T;accounts:BankChoice[];selected:string}){
 const router=useRouter(),[pending,startTransition]=useTransition();
 return <label className="master-field">{t.finance_bank_select}<select aria-label={t.finance_bank_select} value={selected} disabled={pending||!accounts.length} onChange={e=>{const id=e.target.value;startTransition(()=>router.push("/workspace/ledger?account="+encodeURIComponent(id)));}}>{!accounts.length&&<option value="">{t.finance_no_accounts}</option>}{accounts.map(a=><option value={a.id} key={a.id}>{a.name}{a.active?"":" ("+t.inactive+")"}</option>)}</select></label>;
}
export function BankEntryForm({t,organizationId,today,selected,accounts,creationKey,entry}:{t:T;organizationId:string;today:string;selected:string;accounts:BankChoice[];creationKey:string;entry?:EditableEntry}){
 const [kind,setKind]=useState<"in"|"out">(entry?.kind??"out");
 const [accountId,setAccountId]=useState(entry?.accountId??selected),[date,setDate]=useState(entry?.date??today),[amount,setAmount]=useState(entry?decimalMoney(entry.amountPaise):""),[title,setTitle]=useState(entry?.title||""),[note,setNote]=useState(entry?.note??""),[key,setKey]=useState(creationKey);
 const available=accounts.filter(a=>a.active||a.id===entry?.accountId),account=available.find(a=>a.id===accountId);
 const [state,submit,pending]=useActionState(async (_:string,form:FormData)=>{
  const code=await saveBankEntry("",form);
  if(!entry&&(code==="finance_entry_saved"||code==="finance_already_saved")){setAmount("");setTitle("");setNote("");setKey(requestKey());}
  return code;
 },"");
 const linked=entry?.source==="worker";
 return <form action={submit} className="grid gap-3">
  <input type="hidden" name="organizationId" value={organizationId}/><input type="hidden" name="recordId" value={entry?.id??""}/><input type="hidden" name="revision" value={entry?.revision??0}/><input type="hidden" name="creationKey" value={entry?.creationKey??key}/><input type="hidden" name="kind" value={kind}/>
  <fieldset disabled={pending} className="grid gap-3">
   {!linked?<div className="bank-entry-toggle" role="group" aria-label={t.finance_payment_type}><button type="button" data-kind="in" aria-pressed={kind==="in"} onClick={()=>setKind("in")}><ArrowDownLeft size={19}/>{t.finance_in}</button><button type="button" data-kind="out" aria-pressed={kind==="out"} onClick={()=>setKind("out")}><ArrowUpRight size={19}/>{t.finance_out}</button></div>:<p className="muted text-sm">{t.finance_linked} · {t.finance_out}</p>}
   {entry?<label className="master-field">{t.finance_bank_select}<select name="accountId" value={accountId} onChange={e=>setAccountId(e.target.value)} required>{available.map(a=><option value={a.id} key={a.id}>{a.name} · {exactMoney(a.balance)}</option>)}</select></label>:<input type="hidden" name="accountId" value={accountId}/>}
   <div className="grid gap-3 sm:grid-cols-[1fr_1fr]">
    <label className="master-field">{t.finance_amount}<input name="amount" inputMode="decimal" pattern="[0-9]{1,12}([.][0-9]{1,2})?" maxLength={15} required placeholder="0.00" value={amount} onChange={e=>setAmount(e.target.value)}/></label>
    <label className="master-field">{t.finance_date}<input name="date" type="date" min={account?.openingDate??"1900-01-01"} max={today} required value={date} onChange={e=>setDate(e.target.value)}/></label>
   </div>
   <label className="master-field">{t.finance_title}<input name="title" required value={title} maxLength={120} onChange={e=>setTitle(e.target.value)} /></label>
   <label className="master-field">{t.finance_description}<textarea name="note" rows={3} value={note} maxLength={500} onChange={e=>setNote(e.target.value)} /></label>
   <button className="button bank-entry-save" disabled={!account||pending}>{pending?t.pending_action:entry?t.save:kind==="in"?t.finance_bank_save_in:t.finance_bank_save_out}</button>
  </fieldset>
  <FinanceFeedback t={t} code={state}/>
 </form>;
}
