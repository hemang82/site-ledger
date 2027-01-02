"use client";
import {useActionState,useState} from "react";
import {settleLabour,voidLabourPayment} from "@/modules/finance/labour-actions";
import {decimalMoney,exactMoney} from "@/modules/attendance/policy";
import {maxPaise} from "@/modules/billing/policy";
import {FinanceFeedback} from "./finance-forms";
import type en from "@/messages/en.json";
type T=typeof en;
export function LabourSettlement({t,organizationId,worker,date,due,creationKey}:{t:T;organizationId:string;worker:string;date:string;due:string;creationKey:string}){
 const amountDefault=BigInt(due)>BigInt(maxPaise)?decimalMoney(maxPaise):decimalMoney(BigInt(due));
 const [amount,setAmount]=useState(amountDefault);
 const [state,submit,pending]=useActionState(settleLabour,"");
 return <form action={submit} className="grid gap-3" onSubmit={e=>{if(!window.confirm(t.labour_confirm))e.preventDefault();}}>
 <input type="hidden" name="organizationId" value={organizationId}/><input type="hidden" name="workerId" value={worker}/><input type="hidden" name="date" value={date}/><input type="hidden" name="expectedDue" value={due}/><input type="hidden" name="creationKey" value={creationKey}/>
 <div className="flex flex-wrap justify-between items-center"><span className="muted">{t.labour_settle_through} · {date}</span><strong className="text-xl">{exactMoney(due)}</strong></div>
 <label>{t.finance_amount}<input required name="amount" inputMode="decimal" pattern="[0-9]{1,12}([.][0-9]{1,2})?" maxLength={15} value={amount} onChange={e=>setAmount(e.target.value)}/></label>
 <label>{t.finance_description}<textarea name="note" rows={2} maxLength={500}/></label>
 <button className="button" disabled={pending||state==="labour_settled"}>{pending?t.pending_action:t.labour_settle}</button><FinanceFeedback t={t} code={state}/>
 </form>;
}
export function LabourVoid({t,organizationId,id,revision}:{t:T;organizationId:string;id:string;revision:number}){
 const [state,submit,pending]=useActionState(voidLabourPayment,"");
 return <form action={submit} className="grid gap-2" onSubmit={e=>{if(!window.confirm(t.labour_void_confirm))e.preventDefault();}}>
 <input type="hidden" name="organizationId" value={organizationId}/><input type="hidden" name="recordId" value={id}/><input type="hidden" name="revision" value={revision}/>
 <label>{t.finance_void_reason}<input name="reason" minLength={3} maxLength={300} required/></label><button className="button secondary" disabled={pending||state==="labour_payment_voided"}>{t.finance_void}</button><FinanceFeedback t={t} code={state}/>
 </form>;
}
