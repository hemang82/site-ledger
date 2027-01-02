"use client";
import {useRef} from "react";
import {X,ChevronRight} from "lucide-react";
import type en from "@/messages/en.json";
import type {EntryValues} from "@/modules/finance/read";
import {exactMoney} from "@/modules/attendance/policy";
import {dateLabel} from "@/modules/masters/policy";
type T=typeof en;
export function LedgerDetail({t,entry,account,actor,title,direction,children}:{t:T;entry:EntryValues;account:string;actor:string;title:string;direction:"in"|"out"|null;children?:React.ReactNode}){
 const dialog=useRef<HTMLDialogElement>(null);
 return <>
 <button className="erp-ledger-row erp-row-button" type="button" onClick={()=>dialog.current?.showModal()}>
 <span className="grid gap-1 min-w-0 text-left"><span className="erp-row-title"><span>{title}</span><ChevronRight size={16}/></span><span className="muted text-xs">{entry.status==="void"?t.finance_status_void:entry.source==="worker"?t.finance_linked:entry.id.slice(-8).toUpperCase()}</span></span>
 {(["in","out"] as const).map(k=><strong key={k} className={(k==="in"?"bank-positive":"bank-negative")+(entry.status==="void"?" line-through":"")}>{direction===k?exactMoney(entry.amountPaise):"—"}</strong>)}
 <strong>{entry.runningBalance===undefined?"—":exactMoney(entry.runningBalance)}</strong>
 </button>
 <dialog ref={dialog} className="erp-dialog" onClick={e=>{if(e.target===dialog.current)dialog.current?.close()}}>
 <div className="grid gap-4"><div className="flex justify-between items-center gap-2"><h2>{t.finance_details}</h2><button type="button" className="button secondary" aria-label={t.close} onClick={()=>dialog.current?.close()}><X size={20}/></button></div>
 <div className="bank-current-balance"><span>{direction==="in"?t.finance_in:t.finance_out}</span><strong>{exactMoney(entry.amountPaise)}</strong></div>
 <dl className="erp-detail-list">{[[t.finance_transaction_id,entry.id],[t.finance_account,account],[t.finance_date,dateLabel(entry.date)],[t.finance_title,title],[t.finance_description,entry.note||t.finance_no_description],[t.finance_recorded_by,actor||"—"],[t.finance_recorded_at,entry.createdAt?new Intl.DateTimeFormat("en-IN",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Kolkata"}).format(new Date(entry.createdAt)):"—"],[t.finance_previous_balance,entry.runningBalance===undefined?"—":exactMoney(BigInt(entry.runningBalance)+(direction==="in"?-BigInt(entry.amountPaise):BigInt(entry.amountPaise)))],[t.finance_running,entry.runningBalance===undefined?"—":exactMoney(entry.runningBalance)],[t.status_label,entry.status==="posted"?t.finance_status_posted:t.finance_status_void],...(entry.voidReason?[[t.finance_void_reason,entry.voidReason]]:[])].map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
 {children}
 </div>
 </dialog>
 </>;
}
