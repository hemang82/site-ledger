"use client";
import {useActionState,useState,useEffect} from "react";
import {saveAttendance,bulkAttendance} from "@/modules/attendance/actions";
import {exactMoney,wagePaise,parseOt,attendanceStatuses,upadAmountState,type AttendanceStatus} from "@/modules/attendance/policy";
import {type AccountType,accountPaymentMode} from "@/modules/finance/policy";
import {statusTone} from "@/lib/status-tone";
import type en from "@/messages/en.json";
import type {DayGroup} from "@/modules/attendance/read";
type T=typeof en;
export type SheetRow={workerId:string;siteId:string;name:string;tradeKey:string;tradeFallback:boolean;revision:number;workerRevision:number;status:AttendanceStatus|null;otHalfHours:number;remark:string;dailyRatePaise:number;otRatePaise:number;wagePaise:number;canEdit:boolean;savedUpad?:string;siteOptions:{id:string;name:string}[]};
type SheetGroup=DayGroup&{label:string};
type UpadAccount={id:string;name:string;balance:string;type:AccountType};
type UpadDraft={amount:string;accountId?:string;creationKey:string};
function requestKey(){
 const bytes=crypto.getRandomValues(new Uint8Array(16));
 bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;
 const hex=Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("");
 return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join("-");
}
type Draft={status:AttendanceStatus|null;siteId:string;ot:string;remark:string};
const initial=(row:SheetRow):Draft=>({status:row.status,siteId:row.siteId,ot:String(row.otHalfHours/2),remark:row.remark});
function Feedback({t,code}:{t:T;code:string}){return code?<p role="status" className="status text-sm" data-tone={statusTone(code)}>{t[code as keyof T]??t.attendance_error}</p>:null;}
export function AttendanceSheet({t,organizationId,date,site,trade,q,rows,groups,canBulk,canUpad=false,upadAccounts=[]}:{t:T;organizationId:string;date:string;site:string;trade:string;q:string;rows:SheetRow[];groups:SheetGroup[];canBulk:boolean;canUpad?:boolean;upadAccounts?:UpadAccount[]}){
 const [drafts,setDrafts]=useState<Record<string,Draft>>({});
 const [upadDrafts,setUpadDrafts]=useState<Record<string,UpadDraft>>({});
 const [defaultAccount,setDefaultAccount]=useState(upadAccounts.length===1?upadAccounts[0].id:"");
 const [saveState,save,pending]=useActionState(async (_:string,form:FormData)=>{
  const result=await saveAttendance("",form);if(result==="attendance_saved"||result==="attendance_upad_saved"){setDrafts({});setUpadDrafts({});}return result;
 },"");
 const [bulkState,bulk,bulkPending]=useActionState(bulkAttendance,"");
 const changed=rows.filter(r=>r.canEdit&&drafts[r.workerId]&&JSON.stringify(drafts[r.workerId])!==JSON.stringify(initial(r)));
 const invalidAttendance=changed.some(r=>!drafts[r.workerId].status||parseOt(drafts[r.workerId].ot)===null);
 const payload=changed.map(r=>({workerId:r.workerId,siteId:drafts[r.workerId].siteId,revision:r.revision,workerRevision:r.workerRevision,status:drafts[r.workerId].status,otHalfHours:parseOt(drafts[r.workerId].ot),remark:drafts[r.workerId].remark}));
 const eligible=()=>upadAccounts;
 const selectedAccount=(r:SheetRow)=>eligible().find(a=>a.id===(upadDrafts[r.workerId]?.accountId??defaultAccount));
 const paymentRows=canUpad?rows.flatMap(r=>{
  const upad=upadDrafts[r.workerId],d=drafts[r.workerId]??initial(r),amount=upadAmountState(upad?.amount??"");
  if(!upad||amount.kind==="empty")return [];
  const account=selectedAccount(r);
  return [{row:r,upad,d,amount,account,valid:amount.kind==="valid"&&!!account&&!!d.status&&(r.revision>0||changed.some(x=>x.workerId===r.workerId))}];
 }):[];
 const paymentPayload=paymentRows.map(p=>({workerId:p.row.workerId,siteId:p.d.siteId,attendanceRevision:p.row.revision,creationKey:p.upad.creationKey,amount:p.upad.amount,accountId:p.account?.id??""}));
 const invalid=invalidAttendance||paymentRows.some(p=>!p.valid);
 const newUpadTotal=paymentRows.reduce((sum,p)=>sum+BigInt(p.amount.paise),BigInt(0));
 const busy=pending||bulkPending;
 const dirty=changed.length>0||paymentRows.length>0;
 const changedWorkers=new Set([...changed.map(r=>r.workerId),...paymentRows.map(p=>p.row.workerId)]).size;
 const updateUpad=(r:SheetRow,patch:Partial<Omit<UpadDraft,"creationKey">>)=>{
  const fresh:UpadDraft={amount:"",creationKey:requestKey()};
  setUpadDrafts(old=>({...old,[r.workerId]:{...(old[r.workerId]??fresh),...patch}}));
 };
 const accountLabel=(a:UpadAccount)=>a.name+" · "+exactMoney(a.balance);
 const modeLabel=(a:UpadAccount)=>{const mode=accountPaymentMode(a.type);return mode==="bank_transfer"?t.bank_transfer:mode==="upi"?t.finance_upi:t.finance_cash;};
 useEffect(()=>{
  if(!dirty)return;
  const onUnload=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue="";};
  // Also guard internal navigation (Next Link uses a client transition).
  const onClick=(e:MouseEvent)=>{
   if(!(e.target instanceof Element))return;
   const anchor=e.target.closest("a[href]");
   if(anchor&&!window.confirm(t.attendance_upad_discard_confirm)){e.preventDefault();e.stopPropagation();}
  };
  const onSubmit=(e:SubmitEvent)=>{
   if(e.target instanceof HTMLFormElement&&!e.target.hasAttribute("data-hajari-write")&&!window.confirm(t.attendance_upad_discard_confirm))e.preventDefault();
  };
  window.addEventListener("beforeunload",onUnload);document.addEventListener("click",onClick,true);document.addEventListener("submit",onSubmit,true);
  return ()=>{window.removeEventListener("beforeunload",onUnload);document.removeEventListener("click",onClick,true);document.removeEventListener("submit",onSubmit,true);};
 },[dirty,t.attendance_upad_discard_confirm]);
 const update=(r:SheetRow,p:Partial<Draft>)=>setDrafts(old=>({...old,[r.workerId]:{...(old[r.workerId]??initial(r)),...p}}));
 const labels={P:t.attendance_present,H:t.attendance_half,A:t.attendance_absent};
 const pageGroups=groups.filter(g=>rows.some(r=>r.tradeKey===g.tradeKey));
 const hasUnmarked=rows.some(r=>r.canEdit&&!r.revision);
 const markPagePresent=()=>setDrafts(old=>{
  const next={...old};for(const row of rows)if(row.canEdit&&!row.revision&&!(next[row.workerId]?.status??row.status))next[row.workerId]={...(next[row.workerId]??initial(row)),status:"P"};
  return next;
 });
 return <div className="grid gap-4">
 {canBulk&&<details className="panel master-details"><summary className="cursor-pointer text-sm font-semibold text-brand">{t.attendance_bulk_actions}</summary><div className="mt-3 grid gap-3"><p className="muted text-sm">{t.attendance_bulk_note}</p><form data-hajari-write action={bulk} className="flex flex-wrap gap-2" onSubmit={e=>{if(!window.confirm(t.attendance_bulk_confirm))e.preventDefault();}}><input type="hidden" name="organizationId" value={organizationId}/><input type="hidden" name="date" value={date}/><input type="hidden" name="siteId" value={site}/><input type="hidden" name="trade" value={trade}/><input type="hidden" name="q" value={q}/><button className="button secondary" name="kind" value="present" disabled={busy||dirty}>{t.attendance_mark_all}</button><button className="button secondary" name="kind" value="copy" disabled={busy||dirty}>{t.attendance_copy}</button></form><Feedback t={t} code={bulkState}/></div></details>}
 <form data-hajari-write action={save} className="panel grid gap-3"><input type="hidden" name="organizationId" value={organizationId}/><input type="hidden" name="date" value={date}/><input type="hidden" name="rows" value={JSON.stringify(payload)}/><input type="hidden" name="upads" value={JSON.stringify(paymentPayload)}/>
 <div className="flex flex-wrap justify-between items-center gap-2"><h2>{t.attendance_entry_list}</h2>{hasUnmarked&&<button type="button" className="button secondary text-sm" disabled={busy} onClick={markPagePresent}>{t.attendance_page_present}</button>}</div>
 {canUpad&&<div className="hajari-upad-toolbar"><div className="grid gap-1"><strong>{t.attendance_upad_title}</strong><p className="muted text-xs">{t.attendance_upad_note}</p></div>{upadAccounts.length>0?<label>{t.attendance_upad_default_account}<select value={defaultAccount} onChange={e=>setDefaultAccount(e.target.value)} disabled={busy}><option value="">{t.attendance_upad_choose_each}</option>{upadAccounts.map(a=><option key={a.id} value={a.id}>{accountLabel(a)}</option>)}</select></label>:<p className="muted text-sm">{t.attendance_upad_no_account}</p>}</div>}
 {!rows.length&&<p className="muted">{t.attendance_empty}</p>}
 {pageGroups.map(group=><section key={group.tradeKey} className="hajari-group">
  <div className="hajari-group-header"><div><h3>{group.label} <span className="muted text-xs">· {group.total} {t.workers}</span></h3><p className="muted text-xs">{t.attendance_group_saved}: {group.counts.P} {t.attendance_present} · {group.counts.H} {t.attendance_half} · {group.counts.A} {t.attendance_absent} · {group.unmarked} {t.attendance_unmarked}</p></div><div className="hajari-group-amounts"><span>{t.attendance_total_wage}: <strong>{exactMoney(group.wage)}</strong></span>{group.upad!==undefined&&<span>{t.attendance_upad_total_day}: <strong>{exactMoney(group.upad)}</strong></span>}</div></div>
  {rows.filter(r=>r.tradeKey===group.tradeKey).map(r=>{
  const d=drafts[r.workerId]??initial(r),ot=parseOt(d.ot),isDirty=changed.some(x=>x.workerId===r.workerId),preview=d.status&&ot!==null?wagePaise(d.status,r.dailyRatePaise,r.otRatePaise,ot):null;
  const upad=upadDrafts[r.workerId],upadState=upadAmountState(upad?.amount??""),account=selectedAccount(r),choices=eligible(),canRecord=canUpad&&(r.canEdit||r.revision>0)&&(choices.length>0||!!upad?.amount),upadDirty=upadState.kind!=="empty",rowDirty=isDirty||upadDirty;
  return <article key={r.workerId} className="hajari-row"><div className="grid gap-1 min-w-0"><div className="flex flex-wrap items-center gap-2"><strong className="break-words">{r.name}</strong><span className="state-chip" data-tone={rowDirty?"warning":r.revision?"success":"info"}>{rowDirty?t.attendance_unsaved:r.revision?t.attendance_marked:t.attendance_unmarked}</span></div><span className="muted text-sm break-words">{r.siteOptions.find(s=>s.id===d.siteId)?.name??"—"} · {t.daily_wage}: {exactMoney(r.dailyRatePaise)}</span>{r.tradeFallback&&<span className="muted text-xs">{t.attendance_trade_legacy_badge}</span>}</div>
   <div className="hajari-inputs">
    <div className="grid gap-1"><span className="muted text-xs">{t.status_label}</span><div className="hajari-toggle" role="group" aria-label={t.status_label+" "+r.name}>{attendanceStatuses.map(status=><button key={status} type="button" aria-pressed={d.status===status} aria-label={labels[status]} title={labels[status]} data-status={status} disabled={!r.canEdit||busy} onClick={()=>update(r,{status})}>{labels[status]}</button>)}</div></div>
    <label className="hajari-ot">{t.attendance_ot_hours}<input aria-label={t.attendance_ot_hours+" "+r.name} type="number" inputMode="decimal" min="0" max="16" step="0.5" value={d.ot} disabled={!r.canEdit||busy} onChange={e=>update(r,{ot:e.target.value})}/></label>
    <div className="hajari-wage"><span className="muted text-xs">{t.attendance_day_wage}</span><strong className="tabular-nums">{preview===null?"—":exactMoney(preview)}</strong></div>
   </div>
   {(r.savedUpad!==undefined||canRecord)&&<div className="hajari-upad-row">
     {r.savedUpad!==undefined&&<div className="hajari-upad-saved"><span className="muted text-xs">{t.attendance_upad_already}</span><strong className="tabular-nums">{exactMoney(r.savedUpad)}</strong></div>}
     {canRecord&&<label>{t.attendance_upad_amount}<input type="text" inputMode="decimal" maxLength={15} placeholder="0.00" aria-label={t.attendance_upad_amount+" "+r.name} value={upad?.amount??""} disabled={busy} onChange={e=>updateUpad(r,{amount:e.target.value})}/></label>}
     {canRecord&&upadState.kind==="valid"&&<div className="hajari-upad-preview"><span className="muted text-xs">{t.attendance_upad_after_save}</span><strong>{exactMoney(BigInt(r.savedUpad??"0")+BigInt(upadState.paise))}</strong></div>}
     {canRecord&&upadState.kind!=="empty"&&(!defaultAccount||upad?.accountId!==undefined)&&<label>{t.finance_account}<select aria-label={t.finance_account+" "+r.name} value={account?.id??""} disabled={busy} onChange={e=>updateUpad(r,{accountId:e.target.value})}><option value="">{t.finance_select_account}</option>{choices.map(a=><option key={a.id} value={a.id}>{accountLabel(a)}</option>)}</select>{account&&<span className="muted text-xs mt-1 block">{t.finance_mode}: {modeLabel(account)}</span>}</label>}
     {canRecord&&upadState.kind==="valid"&&defaultAccount&&upad?.accountId===undefined&&account&&<button type="button" className="button secondary text-xs hajari-account-override" disabled={busy} onClick={()=>updateUpad(r,{accountId:account.id})}>{account.name} · {t.attendance_upad_change_account}</button>}
     {upadState.kind==="invalid"&&<p className="status text-sm" data-tone="danger">{t.attendance_upad_invalid_amount}</p>}
     {upadState.kind==="valid"&&!account&&<p className="status text-sm" data-tone="warning">{t.finance_select_account}</p>}
     {upadState.kind==="valid"&&!d.status&&<p className="status text-sm" data-tone="warning">{t.attendance_upad_mark_required}</p>}
     {upadState.kind==="valid"&&r.savedUpad!==undefined&&BigInt(r.savedUpad)>BigInt(0)&&<p className="muted text-xs">{t.attendance_upad_additional}</p>}
   </div>}
   <details className="hajari-more"><summary>{t.attendance_more}</summary><div className="grid gap-3 sm:grid-cols-2 mt-2"><label>{t.attendance_actual_site}<select value={d.siteId} disabled={!r.canEdit||busy} onChange={e=>update(r,{siteId:e.target.value})}>{r.siteOptions.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label><label>{t.attendance_remark}<input value={d.remark} maxLength={300} disabled={!r.canEdit||busy} onChange={e=>update(r,{remark:e.target.value})}/></label><span className="muted text-xs">{t.overtime_rate}: {exactMoney(r.otRatePaise)}</span>{isDirty&&<button className="button secondary justify-self-start" type="button" disabled={busy} onClick={()=>setDrafts(old=>{const next={...old};delete next[r.workerId];return next;})}>{t.attendance_reset}</button>}</div></details>
   {ot===null&&<p className="status text-sm" data-tone="danger">{t.attendance_invalid}</p>}
  </article>;
 })}</section>)}
 {(rows.some(r=>r.canEdit)||canUpad&&rows.some(r=>r.revision>0))&&<div className="hajari-save">
  <div className="flex flex-wrap gap-x-4 gap-y-1 items-center text-sm"><span className="muted">{t.attendance_unsaved}: <strong>{changedWorkers}</strong></span>{paymentRows.length>0&&<span>{t.attendance_upad_new_total}: <strong className="tabular-nums">{exactMoney(newUpadTotal)}</strong></span>}</div>
  <button className="button" disabled={!dirty||invalid||busy}>{pending?t.pending_action:paymentRows.length?t.attendance_upad_save:t.attendance_save} ({changedWorkers})</button>
  <Feedback t={t} code={saveState}/>{saveState&&saveState!=="attendance_saved"&&saveState!=="attendance_upad_saved"&&paymentRows.length>0&&<p className="muted text-xs">{t.attendance_upad_rollback}</p>}
 </div>}
 </form>
 </div>;
}
