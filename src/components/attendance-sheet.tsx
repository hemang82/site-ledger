"use client";
import {useActionState,useState,useEffect} from "react";
import {saveAttendance,bulkAttendance} from "@/modules/attendance/actions";
import {exactMoney,wagePaise,parseOt,attendanceStatuses,type AttendanceStatus} from "@/modules/attendance/policy";
import {statusTone} from "@/lib/status-tone";
import type en from "@/messages/en.json";
type T=typeof en;
export type SheetRow={workerId:string;siteId:string;name:string;revision:number;workerRevision:number;status:AttendanceStatus|null;otHalfHours:number;remark:string;dailyRatePaise:number;otRatePaise:number;wagePaise:number;canEdit:boolean;siteOptions:{id:string;name:string}[]};
type Draft={status:AttendanceStatus|null;siteId:string;ot:string;remark:string};
const initial=(row:SheetRow):Draft=>({status:row.status,siteId:row.siteId,ot:String(row.otHalfHours/2),remark:row.remark});
function Feedback({t,code}:{t:T;code:string}){return code?<p role="status" className="status text-sm" data-tone={statusTone(code)}>{t[code as keyof T]??t.attendance_error}</p>:null;}
export function AttendanceSheet({t,organizationId,date,site,rows,canBulk}:{t:T;organizationId:string;date:string;site:string;rows:SheetRow[];canBulk:boolean}){
 const [drafts,setDrafts]=useState<Record<string,Draft>>({});
 const [saveState,save,pending]=useActionState(async (_:string,form:FormData)=>{
  const result=await saveAttendance("",form);if(result==="attendance_saved")setDrafts({});return result;
 },"");
 const [bulkState,bulk,bulkPending]=useActionState(bulkAttendance,"");
 const changed=rows.filter(r=>r.canEdit&&drafts[r.workerId]&&JSON.stringify(drafts[r.workerId])!==JSON.stringify(initial(r)));
 const invalid=changed.some(r=>!drafts[r.workerId].status||parseOt(drafts[r.workerId].ot)===null);
 const payload=changed.map(r=>({workerId:r.workerId,siteId:drafts[r.workerId].siteId,revision:r.revision,workerRevision:r.workerRevision,status:drafts[r.workerId].status,otHalfHours:parseOt(drafts[r.workerId].ot),remark:drafts[r.workerId].remark}));
 const busy=pending||bulkPending;
 const dirty=changed.length>0;
 useEffect(()=>{
  if(!dirty)return;
  const onUnload=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue="";};
  // Also guard internal navigation (Next Link uses a client transition).
  const onClick=(e:MouseEvent)=>{
   if(!(e.target instanceof Element))return;
   const anchor=e.target.closest("a[href]");
   if(anchor&&!window.confirm(t.attendance_discard_confirm)){e.preventDefault();e.stopPropagation();}
  };
  const onSubmit=(e:SubmitEvent)=>{
   if(e.target instanceof HTMLFormElement&&!e.target.hasAttribute("data-hajari-write")&&!window.confirm(t.attendance_discard_confirm))e.preventDefault();
  };
  window.addEventListener("beforeunload",onUnload);document.addEventListener("click",onClick,true);document.addEventListener("submit",onSubmit,true);
  return ()=>{window.removeEventListener("beforeunload",onUnload);document.removeEventListener("click",onClick,true);document.removeEventListener("submit",onSubmit,true);};
 },[dirty,t.attendance_discard_confirm]);
 const update=(r:SheetRow,p:Partial<Draft>)=>setDrafts(old=>({...old,[r.workerId]:{...(old[r.workerId]??initial(r)),...p}}));
 const labels={P:t.attendance_present,H:t.attendance_half,A:t.attendance_absent};
 return <div className="grid gap-4">
 {canBulk&&<section className="panel grid gap-3"><p className="muted text-sm">{t.attendance_bulk_note}</p><form data-hajari-write action={bulk} className="flex flex-wrap gap-2" onSubmit={e=>{if(!window.confirm(t.attendance_bulk_confirm))e.preventDefault();}}><input type="hidden" name="organizationId" value={organizationId}/><input type="hidden" name="date" value={date}/><input type="hidden" name="siteId" value={site}/><button className="button secondary" name="kind" value="present" disabled={busy||dirty}>{t.attendance_mark_all}</button><button className="button secondary" name="kind" value="copy" disabled={busy||dirty}>{t.attendance_copy}</button></form><Feedback t={t} code={bulkState}/></section>}
 <form data-hajari-write action={save} className="panel grid gap-3"><input type="hidden" name="organizationId" value={organizationId}/><input type="hidden" name="date" value={date}/><input type="hidden" name="rows" value={JSON.stringify(payload)}/>
 <div className="flex flex-wrap justify-between items-center gap-2"><h2>{t.attendance}</h2><span className="muted text-sm">{t.attendance_unsaved}: {changed.length}</span></div>
 {!rows.length&&<p className="muted">{t.attendance_empty}</p>}
 {rows.map(r=>{
  const d=drafts[r.workerId]??initial(r),ot=parseOt(d.ot),isDirty=changed.some(x=>x.workerId===r.workerId),preview=d.status&&ot!==null?wagePaise(d.status,r.dailyRatePaise,r.otRatePaise,ot):null;
  return <article key={r.workerId} className="hajari-row"><div className="grid gap-1 min-w-0"><div className="flex flex-wrap items-center gap-2"><strong className="break-words">{r.name}</strong><span className="state-chip" data-tone={isDirty?"warning":r.revision?"success":"info"}>{isDirty?t.attendance_unsaved:r.revision?t.attendance_marked:t.attendance_unmarked}</span></div><span className="muted text-sm break-words">{r.siteOptions.find(s=>s.id===d.siteId)?.name??"—"} · {t.daily_wage}: {exactMoney(r.dailyRatePaise)}</span></div>
   <div className="hajari-inputs">
    <div className="grid gap-1"><span className="muted text-xs">{t.status_label}</span><div className="hajari-toggle" role="group" aria-label={t.status_label+" "+r.name}>{attendanceStatuses.map(status=><button key={status} type="button" aria-pressed={d.status===status} aria-label={labels[status]} title={labels[status]} data-status={status} disabled={!r.canEdit||busy} onClick={()=>update(r,{status})}>{status}</button>)}</div></div>
    <label className="hajari-ot">{t.attendance_ot_hours}<input aria-label={t.attendance_ot_hours+" "+r.name} type="number" inputMode="decimal" min="0" max="16" step="0.5" value={d.ot} disabled={!r.canEdit||busy} onChange={e=>update(r,{ot:e.target.value})}/></label>
    <div className="hajari-wage"><span className="muted text-xs">{t.attendance_day_wage}</span><strong className="tabular-nums">{preview===null?"—":exactMoney(preview)}</strong></div>
   </div>
   <details className="hajari-more"><summary>{t.attendance_more}</summary><div className="grid gap-3 sm:grid-cols-2 mt-2"><label>{t.attendance_actual_site}<select value={d.siteId} disabled={!r.canEdit||busy} onChange={e=>update(r,{siteId:e.target.value})}>{r.siteOptions.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label><label>{t.attendance_remark}<input value={d.remark} maxLength={300} disabled={!r.canEdit||busy} onChange={e=>update(r,{remark:e.target.value})}/></label><span className="muted text-xs">{t.overtime_rate}: {exactMoney(r.otRatePaise)}</span>{isDirty&&<button className="button secondary justify-self-start" type="button" disabled={busy} onClick={()=>setDrafts(old=>{const next={...old};delete next[r.workerId];return next;})}>{t.attendance_reset}</button>}</div></details>
   {ot===null&&<p className="status text-sm" data-tone="danger">{t.attendance_invalid}</p>}
  </article>;
 })}
 {rows.some(r=>r.canEdit)&&<div className="hajari-save"><button className="button" disabled={!dirty||invalid||busy}>{pending?t.pending_action:t.attendance_save} ({changed.length})</button><Feedback t={t} code={saveState}/></div>}
 </form>
 </div>;
}
