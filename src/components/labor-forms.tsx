"use client";
import {useActionState,useState} from "react";
import {saveWorker,setWorkerActive,saveTrade,saveContractor,setTradeArchived,setContractorArchived} from "@/modules/labor/actions";
import {dailyRateSchema,defaultOvertimePaise,standardTrades} from "@/modules/labor/policy";
import {money} from "@/modules/billing/policy";
import {statusTone} from "@/lib/status-tone";
import type en from "@/messages/en.json";
type T=typeof en;
function newCreationKey(){
 const b=crypto.getRandomValues(new Uint8Array(16));b[6]=(b[6]&15)|64;b[8]=(b[8]&63)|128;
 const hex=Array.from(b,v=>v.toString(16).padStart(2,"0")).join("");
 return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join("-");
}
export type Choice={id:string;name:string;archived?:boolean};
type FieldProps={name:string;label:string;initial?:string;required?:boolean;maxLength?:number;type?:string;pattern?:string;inputMode?:"decimal"|"tel";multiline?:boolean;minLength?:number};
function Field({name,label,initial="",required,maxLength,type="text",pattern,inputMode,multiline,minLength}:FieldProps){
 const [value,setValue]=useState(initial);
 return <label className="master-field">{label}{multiline?<textarea name={name} rows={3} maxLength={maxLength} value={value} onChange={e=>setValue(e.target.value)}/>:<input name={name} type={type} required={required} minLength={minLength} maxLength={maxLength} pattern={pattern} inputMode={inputMode} value={value} onChange={e=>setValue(e.target.value)}/>}</label>;
}
function Select({name,label,initial,options,empty,required=true}:{name:string;label:string;initial:string;options:Choice[];empty:string;required?:boolean}){
 const [value,setValue]=useState(initial);
 return <label className="master-field">{label}<select name={name} value={value} onChange={e=>setValue(e.target.value)} required={required}><option value="" disabled={required}>{empty}</option>{options.map(o=><option key={o.id} value={o.id}>{o.name}</option>)}</select></label>;
}
function Feedback({t,state}:{t:T;state:string}){return state?<p role="status" className="status text-sm" data-tone={statusTone(state)}>{t[state as keyof T]??t.master_error}</p>:null;}
function options(t:T,choices:Choice[],current?:string){return choices.filter(c=>!c.archived||c.id===current).map(c=>({...c,name:c.name+(c.archived?" ("+t.archived+")":"")}));}
export type WorkerValues={id:string;creationKey:string;revision:number;name:string;phone:string;siteId:string;trade:string;contractorId:string;contractorName:string;dailyRatePaise:number;otRatePaise:number;openingBalancePaise:number;joinedOn:string;notes:string};
export function WorkerForm({t,organizationId,worker,creationKey,sites,trades,contractors,chooseContractor,today,initialSite="",initialTrade=""}:{t:T;organizationId:string;worker?:WorkerValues;creationKey:string;sites:Choice[];trades:Choice[];contractors:Choice[];chooseContractor:boolean;today:string;initialSite?:string;initialTrade?:string}){
 const [result,submit,pending]=useActionState(async (_:{code:string;key:string},form:FormData)=>({code:await saveWorker("",form),key:String(form.get("creationKey")??"")}),{code:"",key:""});
 const [daily,setDaily]=useState(worker?String(worker.dailyRatePaise/100):"");
 const parsed=dailyRateSchema.safeParse(daily);
 const [ot,setOt]=useState(worker?String(worker.otRatePaise/100):"");
 const [createKey,setCreateKey]=useState(creationKey);
 const [reset,setReset]=useState(0);
 // Create requests keep their idempotency key across refreshes, even if the response is lost.
 const state=result.key===(worker?.creationKey??createKey)?result.code:"";
 const saved=!worker&&(state==="worker_saved"||state==="worker_already_saved");
 const tradeOptions=[...standardTrades.map(id=>({id,name:t[`trade_${id}`]})),...options(t,trades,worker?.trade)];
 const siteOptions=options(t,sites,worker?.siteId);
 const contractorOptions=options(t,contractors,worker?.contractorId);
 return <form action={submit} className="grid gap-4">
 <input type="hidden" name="organizationId" value={organizationId}/><input type="hidden" name="recordId" value={worker?.id??""}/><input type="hidden" name="revision" value={worker?.revision??0}/><input type="hidden" name="creationKey" value={worker?.creationKey??createKey}/>
 <fieldset disabled={pending||saved} className="grid gap-4"><div className="grid gap-4 md:grid-cols-2" key={reset}>
 <Field name="name" label={t.worker_name} initial={worker?.name} required minLength={2} maxLength={120}/><Field name="phone" label={t.mobile_optional} initial={worker?.phone} type="tel" pattern="[6-9][0-9]{9}" maxLength={10}/>
 <Select name="siteId" label={t.default_site} initial={worker?.siteId??(siteOptions.some(s=>s.id===initialSite)?initialSite:"")} empty={t.select_site} options={siteOptions}/>
 <Select name="trade" label={t.trade} initial={worker?.trade??(tradeOptions.some(c=>c.id===initialTrade)?initialTrade:"")} empty={t.select_trade} options={tradeOptions}/>
 {chooseContractor?<Select name="contractorId" label={t.contractor_optional} initial={worker?.contractorId??""} empty={t.direct_worker} options={contractorOptions} required={false}/>:<div><input type="hidden" name="contractorId" value={worker?.contractorId??""}/><p className="muted text-sm">{t.contractor_optional}</p><p>{worker?.contractorName||t.direct_worker}</p></div>}
 <Field name="joinedOn" label={t.joining_date} initial={worker?.joinedOn??today} type="date" required/>
 <label>{t.daily_wage}<input name="dailyRate" value={daily} onChange={e=>setDaily(e.target.value)} required inputMode="decimal" maxLength={11} pattern="[0-9]{1,8}([.][0-9]{1,2})?"/></label>
 <label>{t.overtime_rate}<input name="otRate" value={ot} onChange={e=>setOt(e.target.value)} inputMode="decimal" maxLength={11} pattern="[0-9]{1,8}([.][0-9]{1,2})?" placeholder={parsed.success?String(defaultOvertimePaise(parsed.data)/100):"0"}/><small className="muted">{t.ot_default_note}{parsed.success&&ot===""?" ("+money(defaultOvertimePaise(parsed.data))+")":""}</small></label>
 <div className="md:col-span-2"><Field name="openingBalance" label={t.opening_balance} initial={worker?String(worker.openingBalancePaise/100):"0"} required inputMode="decimal" maxLength={14} pattern="-?[0-9]{1,10}([.][0-9]{1,2})?"/><p className="muted text-sm mt-1">{t.opening_balance_note}</p></div>
 <div className="md:col-span-2"><Field name="notes" label={t.worker_notes} initial={worker?.notes} maxLength={1000} multiline/></div></div>
 <button className="button justify-self-start" disabled={pending||saved||!siteOptions.length}>{pending?t.pending_action:worker?t.save:t.add_worker}</button></fieldset>
 <Feedback t={t} state={state}/>
 {saved&&<button className="button secondary justify-self-start" type="button" onClick={()=>{setCreateKey(newCreationKey());setDaily("");setOt("");setReset(v=>v+1);}}>{t.add_another_worker}</button>}
 </form>;
}
export function WorkerStatusForm({t,organizationId,id,revision,siteId,active}:{t:T;organizationId:string;id:string;revision:number;siteId:string;active:boolean}){
 const [state,submit,pending]=useActionState(setWorkerActive,"");
 return <form action={submit} className="grid gap-2"><input type="hidden" name="organizationId" value={organizationId}/><input type="hidden" name="recordId" value={id}/><input type="hidden" name="revision" value={revision}/><input type="hidden" name="siteId" value={siteId}/><input type="hidden" name="active" value={String(!active)}/><button className="button secondary justify-self-start" disabled={pending}>{pending?t.pending_action:active?t.deactivate_worker:t.activate_worker}</button><Feedback t={t} state={state}/></form>;
}
export type DirectoryValues={id:string;revision:number;name:string;phone?:string;contactPerson?:string;notes?:string};
export function DirectoryForm({t,organizationId,kind,record}:{t:T;organizationId:string;kind:"trade"|"contractor";record?:DirectoryValues}){
 const [state,submit,pending]=useActionState(kind==="trade"?saveTrade:saveContractor,"");
 return <form action={submit} className="grid gap-4"><input type="hidden" name="organizationId" value={organizationId}/><input type="hidden" name="recordId" value={record?.id??""}/><input type="hidden" name="revision" value={record?.revision??0}/>
 <Field name="name" label={kind==="trade"?t.trade_name:t.contractor_name} initial={record?.name} required minLength={2} maxLength={kind==="trade"?80:120}/>
 {kind==="contractor"&&<><div className="grid gap-4 md:grid-cols-2"><Field name="contactPerson" label={t.contact_person} initial={record?.contactPerson} maxLength={120}/><Field name="phone" label={t.mobile_optional} initial={record?.phone} type="tel" maxLength={10} pattern="[6-9][0-9]{9}"/></div><Field name="notes" label={t.worker_notes} initial={record?.notes} maxLength={1000} multiline/></>}
 <button className="button justify-self-start" disabled={pending}>{pending?t.pending_action:record?t.save:kind==="trade"?t.add_trade:t.add_contractor}</button><Feedback state={state} t={t}/></form>;
}
export function DirectoryStatusForm({t,organizationId,kind,id,revision,archived}:{t:T;organizationId:string;kind:"trade"|"contractor";id:string;revision:number;archived:boolean}){
 const [state,submit,pending]=useActionState(kind==="trade"?setTradeArchived:setContractorArchived,"");
 return <form action={submit} className="grid gap-2"><input type="hidden" name="organizationId" value={organizationId}/><input type="hidden" name="recordId" value={id}/><input type="hidden" name="revision" value={revision}/><input type="hidden" name="archived" value={String(!archived)}/><button className="button secondary justify-self-start" disabled={pending}>{pending?t.pending_action:archived?t.restore_record:t.archive_record}</button><Feedback state={state} t={t}/></form>;
}
