"use client";
import {useActionState,useState} from "react";
import {saveAccount,setAccountActive,saveFinanceCategory,setCategoryActive,saveFinancialEntry,voidFinancialEntry} from "@/modules/finance/actions";
import {accountTypes,entryKinds,paymentTypes,workerPaymentModes,type EntryKind} from "@/modules/finance/policy";
import {exactMoney,decimalMoney} from "@/modules/attendance/policy";
import {categoryChoices} from "@/modules/finance/labels";
import {statusTone} from "@/lib/status-tone";
import type {AccountOption,CategoryOption,EntryValues,SiteOption} from "@/modules/finance/read";
import type en from "@/messages/en.json";
type T=typeof en;
const uuid=()=>{const b=crypto.getRandomValues(new Uint8Array(16));b[6]=(b[6]&15)|64;b[8]=(b[8]&63)|128;const h=Array.from(b,v=>v.toString(16).padStart(2,"0")).join("");return [h.slice(0,8),h.slice(8,12),h.slice(12,16),h.slice(16,20),h.slice(20)].join("-");};
export function FinanceFeedback({t,code}:{t:T;code:string}){return code?<p role="status" className="status text-sm" data-tone={statusTone(code)}>{t[code as keyof T]??t.finance_error}</p>:null;}
type Opt={id:string;name:string};
function Select({name,label,value,onChange,options,empty,required=true,disabled}:{name:string;label:string;value:string;onChange:(v:string)=>void;options:Opt[];empty?:string;required?:boolean;disabled?:boolean}){
 return <label className="master-field">{label}<select name={name} value={value} onChange={e=>onChange(e.target.value)} required={required} disabled={disabled}>{empty!==undefined&&<option value="" disabled={required}>{empty}</option>}{options.map(o=><option key={o.id} value={o.id}>{o.name}</option>)}</select></label>;
}
function Field({name,label,value,onChange,type="text",required,maxLength,max,min,pattern,inputMode}:{name:string;label:string;value:string;onChange:(v:string)=>void;type?:string;required?:boolean;maxLength?:number;max?:string;min?:string;pattern?:string;inputMode?:"decimal"|"numeric"}){
 return <label className="master-field">{label}<input name={name} value={value} onChange={e=>onChange(e.target.value)} type={type} required={required} maxLength={maxLength} max={max} min={min} pattern={pattern} inputMode={inputMode}/></label>;
}
const siteChoices=(t:T,sites:SiteOption[])=>sites.map(s=>({id:s.id,name:s.name+(s.archived?" ("+t.archived+")":"")}));
export function AccountForm({t,organizationId,sites,account,today,allowGlobal}:{t:T;organizationId:string;sites:SiteOption[];account?:AccountOption;today:string;allowGlobal:boolean}){
 const [state,submit,pending]=useActionState(saveAccount,"");
 const [v,setV]=useState({name:account?.name??"",type:account?.type??"bank",siteId:account?.siteId??(allowGlobal?"":sites[0]?.id??""),last4:account?.last4??"",ifsc:account?.ifsc??"",openingBalance:account?decimalMoney(account.openingBalancePaise):"0",openingDate:account?.openingDate??today});
 const update=(k:keyof typeof v,value:string)=>setV(p=>({...p,[k]:value}));
 const field=(k:keyof typeof v,label:string,props:Partial<Parameters<typeof Field>[0]>={})=><Field name={k} label={label} value={v[k]} onChange={s=>update(k,s)} {...props}/>;
 return <form className="grid gap-3" action={submit}><input type="hidden" name="organizationId" value={organizationId}/><input type="hidden" name="recordId" value={account?.id??""}/><input type="hidden" name="revision" value={account?.revision??0}/>
 <div className="grid gap-3 sm:grid-cols-2">{field("name",t.finance_account_name,{required:true,maxLength:120})}<Select name="type" label={t.finance_account_type} value={v.type} onChange={s=>{update("type",s);if(s!=="bank"){update("last4","");update("ifsc","");}}} options={accountTypes.map(id=>({id,name:t[`finance_${id}`]}))}/>
 <Select name="siteId" label={t.finance_site} value={v.siteId} onChange={s=>update("siteId",s)} options={siteChoices(t,sites)} empty={allowGlobal?t.finance_company_wide:undefined} required={!allowGlobal}/>
 {field("openingDate",t.finance_opening_date,{type:"date",max:today,min:"1900-01-01",required:true})}{field("openingBalance",t.finance_opening,{required:true,inputMode:"decimal",maxLength:16})}
 {v.type==="bank"?<>{field("last4",t.finance_last4,{inputMode:"numeric",pattern:"[0-9]{4}",maxLength:4})}{field("ifsc",t.ifsc,{maxLength:11})}</>:<><input type="hidden" name="last4" value=""/><input type="hidden" name="ifsc" value=""/></>}</div><button className="button justify-self-start" disabled={pending}>{pending?t.pending_action:account?t.save:t.finance_add_account}</button><FinanceFeedback t={t} code={state}/></form>;
}
export function ActiveForm({t,organizationId,id,revision,active,kind}:{t:T;organizationId:string;id:string;revision:number;active:boolean;kind:"account"|"category"}){
 const [state,submit,pending]=useActionState(kind==="account"?setAccountActive:setCategoryActive,"");
 return <form action={submit} className="grid gap-2"><input type="hidden" name="organizationId" value={organizationId}/><input type="hidden" name="recordId" value={id}/><input type="hidden" name="revision" value={revision}/><input type="hidden" name="active" value={String(!active)}/><button className="button secondary justify-self-start" disabled={pending}>{active?t.finance_inactive:t.finance_active}</button><FinanceFeedback t={t} code={state}/></form>;
}
export function CategoryForm({t,organizationId,category}:{t:T;organizationId:string;category?:CategoryOption}){
 const [state,submit,pending]=useActionState(saveFinanceCategory,"");const [name,setName]=useState(category?.name??""),[kind,setKind]=useState<string>(category?.kind??"out");
 return <form action={submit} className="grid gap-3"><input type="hidden" name="organizationId" value={organizationId}/><input type="hidden" name="recordId" value={category?.id??""}/><input type="hidden" name="revision" value={category?.revision??0}/><Field label={t.finance_category_name} name="name" value={name} onChange={setName} maxLength={80} required/>{category?<input type="hidden" name="kind" value={category.kind}/>:<Select name="kind" label={t.status_label} value={kind} onChange={setKind} options={[{id:"out",name:t.finance_out},{id:"in",name:t.finance_in}]}/>}<button className="button justify-self-start" disabled={pending}>{pending?t.pending_action:category?t.save:t.finance_add_category}</button><FinanceFeedback t={t} code={state}/></form>;
}
type EntryFormProps={t:T;organizationId:string;today:string;accounts:AccountOption[];sites:SiteOption[];categories:CategoryOption[];entry?:EntryValues;worker?:{id:string;name:string;siteId:string};creationKey:string;defaultAccount?:string;defaultSite?:string;allowGlobal:boolean;quick?:boolean};
export function EntryForm({t,organizationId,today,accounts,sites,categories,entry,worker,creationKey,defaultAccount,defaultSite,allowGlobal,quick}:EntryFormProps){
 const source=entry?.source??(worker?"worker":"manual");
 const available=accounts.filter(a=>a.active||a.id===entry?.accountId||a.id===entry?.toAccountId);
 const [key,setKey]=useState(creationKey);
 const defaults=()=>({kind:entry?.kind??"out" as EntryKind,amount:entry?decimalMoney(entry.amountPaise):"",date:entry?.date??today,accountId:entry?.accountId??defaultAccount??"",toAccountId:entry?.toAccountId??"",siteId:entry?.siteId??worker?.siteId??defaultSite??(allowGlobal?"":sites[0]?.id??""),category:entry?.category??(source==="worker"?"labor":""),party:entry?.party??"",reference:entry?.reference??"",note:entry?.note??"",paymentType:entry?.paymentType||"upad",mode:entry?.mode||"cash"});
 const [v,setV]=useState(defaults);
 const [result,submit,pending]=useActionState(async (_:{code:string;key:string},form:FormData)=>({code:await saveFinancialEntry("",form),key:String(form.get("creationKey")??"")}),{code:"",key:""});
 const state=result.key===key?result.code:"",saved=!entry&&(state==="finance_entry_saved"||state==="finance_already_saved");
 const update=(k:keyof typeof v,value:string)=>setV(p=>({...p,[k]:value}));
 const selectAccount=(k:"accountId"|"toAccountId",id:string)=>{
  setV(p=>{const n={...p,[k]:id};const a=accounts.find(x=>x.id===n.accountId),b=accounts.find(x=>x.id===n.toAccountId);
   if(n.kind!=="transfer"&&a?.siteId)n.siteId=a.siteId;
   if(n.kind==="transfer"&&a&&b)n.siteId=a.siteId===b.siteId?a.siteId:"";
   return n;});
 };
 const field=(k:keyof typeof v,label:string,props:Partial<Parameters<typeof Field>[0]>={})=><Field name={k} label={label} value={v[k]} onChange={s=>update(k,s)} {...props}/>;
 const accOpts=available.map(a=>({id:a.id,name:a.name+" · "+exactMoney(a.balance)+(a.active?"":" ("+t.inactive+")")}));
 const categoryOpts=v.kind==="transfer"?[]:categoryChoices(t,categories,v.kind,entry?.category);
 return <form action={submit} className="grid gap-3"><input type="hidden" name="organizationId" value={organizationId}/><input type="hidden" name="recordId" value={entry?.id??""}/><input type="hidden" name="revision" value={entry?.revision??0}/><input type="hidden" name="creationKey" value={entry?.creationKey??key}/><input type="hidden" name="source" value={source}/><input type="hidden" name="workerId" value={entry?.workerId||worker?.id||""}/>
 <fieldset disabled={pending||saved} className={"grid gap-3 "+(quick?"sm:grid-cols-2 lg:grid-cols-3":"sm:grid-cols-2")}>
 {source==="worker"?<><input type="hidden" name="kind" value="out"/><input type="hidden" name="category" value="labor"/><input type="hidden" name="party" value=""/><input type="hidden" name="toAccountId" value=""/><Select name="paymentType" label={t.finance_payment_type} value={v.paymentType} onChange={s=>update("paymentType",s)} options={paymentTypes.map(id=>({id,name:t[`finance_${id}`]}))}/><Select name="mode" label={t.finance_mode} value={v.mode} onChange={s=>update("mode",s)} options={workerPaymentModes.map(id=>({id,name:id==="cash"?t.finance_cash:id==="upi"?t.finance_upi:id==="bank_transfer"?t.bank_transfer:t.cheque}))}/></>:<><input type="hidden" name="paymentType" value=""/><input type="hidden" name="mode" value=""/><Select name="kind" label={t.status_label} value={v.kind} onChange={s=>setV(p=>({...p,kind:s as EntryKind,toAccountId:"",category:"",siteId:accounts.find(a=>a.id===p.accountId)?.siteId||p.siteId}))} options={entryKinds.filter(id=>!quick||id!=="transfer").map(id=>({id,name:t[`finance_${id}`]}))}/></>}
 {field("amount",t.finance_amount,{required:true,inputMode:"decimal",maxLength:15,pattern:"[0-9]{1,12}([.][0-9]{1,2})?"})}
 {quick?<input type="hidden" name="date" value={today}/>:field("date",t.finance_date,{required:true,type:"date",min:"1900-01-01",max:today})}
 <Select name="accountId" label={t.finance_account} value={v.accountId} onChange={id=>selectAccount("accountId",id)} options={accOpts} empty={t.finance_select_account}/>
 {source==="manual"&&(v.kind==="transfer"?<><Select name="toAccountId" label={t.finance_to_account} value={v.toAccountId} onChange={id=>selectAccount("toAccountId",id)} options={accOpts.filter(a=>a.id!==v.accountId)} empty={t.finance_select_account}/><input type="hidden" name="category" value=""/></>:<><input type="hidden" name="toAccountId" value=""/><Select name="category" label={t.finance_category} value={v.category} onChange={s=>update("category",s)} options={categoryOpts} empty={t.finance_select_category}/></>)}
 <Select name="siteId" label={t.finance_site} value={v.siteId} onChange={s=>update("siteId",s)} options={siteChoices(t,sites)} empty={allowGlobal&&source==="manual"?t.finance_company_wide:t.select_site} required={!allowGlobal||source==="worker"}/>
 {source==="manual"&&(quick?<input type="hidden" name="party" value=""/>:field("party",t.finance_party,{maxLength:120}))}
 {quick?<input type="hidden" name="reference" value=""/>:field("reference",t.finance_reference,{maxLength:100})}{field("note",t.finance_note,{maxLength:500})}
 <button className="button justify-self-start self-end" disabled={pending||saved||!available.length}>{pending?t.pending_action:entry?t.save:source==="worker"?t.finance_add_payment:t.save}</button></fieldset>
 <FinanceFeedback t={t} code={state}/>{saved&&<button className="button secondary justify-self-start" type="button" onClick={()=>{setKey(uuid());setV(defaults());}}>{t.finance_add_another}</button>}</form>;
}
export function VoidEntryForm({t,organizationId,entry}:{t:T;organizationId:string;entry:EntryValues}){
 const [state,submit,pending]=useActionState(voidFinancialEntry,""),[reason,setReason]=useState("");
 return <form className="grid gap-2" action={submit} onSubmit={e=>{if(!window.confirm(t.finance_void_confirm))e.preventDefault();}}><input type="hidden" name="organizationId" value={organizationId}/><input type="hidden" name="recordId" value={entry.id}/><input type="hidden" name="revision" value={entry.revision}/><Field name="reason" label={t.finance_void_reason} value={reason} onChange={setReason} required maxLength={300}/><button className="button secondary justify-self-start" disabled={pending}>{t.finance_void}</button><FinanceFeedback t={t} code={state}/></form>;
}
