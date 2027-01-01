"use client";
import {useActionState,useState} from "react";
import {saveCompanyProfile,saveClient,setClientArchived,saveSite,setSiteArchived} from "@/modules/masters/actions";
import {gstStates} from "@/modules/masters/policy";
import {statusTone} from "@/lib/status-tone";
import type en from "@/messages/en.json";
type T=typeof en;
type FieldProps={label:string;name:string;initial?:string;required?:boolean;maxLength?:number;minLength?:number;type?:string;inputMode?:"text"|"numeric"|"decimal"|"email"|"tel";pattern?:string;multiline?:boolean};
function Field({label,name,initial="",required,maxLength,minLength,type="text",inputMode,pattern,multiline}:FieldProps){
 const [value,setValue]=useState(initial);
 return <label className="master-field">{label}{multiline?<textarea rows={3} name={name} value={value} onChange={e=>setValue(e.target.value)} required={required} maxLength={maxLength} minLength={minLength}/>:<input name={name} type={type} value={value} onChange={e=>setValue(e.target.value)} required={required} maxLength={maxLength} minLength={minLength} inputMode={inputMode} pattern={pattern} autoComplete="off"/>}</label>;
}
function Select({label,name,initial="",options,required=true}:{label:string;name:string;initial?:string;options:{value:string;label:string}[];required?:boolean}){
 const [value,setValue]=useState(initial);
 return <label className="master-field">{label}<select name={name} value={value} onChange={e=>setValue(e.target.value)} required={required}>{options.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select></label>;
}
function Feedback({state,t}:{state:string;t:T}){return state?<p className="status text-sm" data-tone={statusTone(state)} role="status">{t[state as keyof T]??t.master_error}</p>:null;}
function Submit({t,pending,label}:{t:T;pending:boolean;label?:string}){return <button className="button justify-self-start" disabled={pending}>{pending?t.pending_action:label??t.save}</button>;}
function TaxFields({t,lang,values}:{t:T;lang:string;values:{stateCode?:string;pan?:string;gstin?:string}}){
 return <div className="grid gap-4 md:grid-cols-3"><Select label={t.state_code} name="stateCode" initial={values.stateCode} options={[{value:"",label:t.select_state},...gstStates.map(s=>({value:s[0],label:s[0]+" – "+s[lang==="gu"?2:1]}))]}/><Field label={t.pan_optional} name="pan" initial={values.pan} maxLength={10}/><Field label={t.gstin_optional} name="gstin" initial={values.gstin} maxLength={15}/></div>;
}
export type ProfileValues={revision:number;legalName:string;proprietor:string;address:string;city:string;district:string;pincode:string;stateCode:string;pan:string;gstin:string;udyam:string;udyamCategory:string;signatory:string;gstDefault:string;bankName:string;branch:string;ifsc:string;bankLast4:string};
export function ProfileForm({t,lang,organizationId,profile,keyConfigured}:{t:T;lang:string;organizationId:string;profile:ProfileValues;keyConfigured:boolean}){
 const [bankAction,setBankAction]=useState("keep");
 const [state,submit,pending]=useActionState(saveCompanyProfile,"");
 return <form className="grid gap-5" action={submit}>
 <input type="hidden" name="organizationId" value={organizationId}/><input type="hidden" name="revision" value={profile.revision}/>
 <section className="panel grid gap-4"><h2>{t.firm_identity}</h2><div className="grid gap-4 md:grid-cols-2"><Field label={t.legal_firm_name} name="legalName" initial={profile.legalName} required minLength={2} maxLength={120}/><Field label={t.proprietor_optional} name="proprietor" initial={profile.proprietor} maxLength={120}/><div className="md:col-span-2"><Field label={t.registered_address} name="address" initial={profile.address} required minLength={3} maxLength={500} multiline/></div><Field label={t.city} name="city" initial={profile.city} required minLength={2} maxLength={100}/><Field label={t.district} name="district" initial={profile.district} required minLength={2} maxLength={100}/><Field label={t.pincode} name="pincode" initial={profile.pincode} required maxLength={6} inputMode="numeric" pattern="[1-9][0-9]{5}"/><Field label={t.signatory_optional} name="signatory" initial={profile.signatory} maxLength={120}/></div></section>
 <section className="panel grid gap-4"><h2>{t.tax_identity}</h2><TaxFields t={t} lang={lang} values={profile}/><div className="grid gap-4 md:grid-cols-3"><Field label={t.udyam_optional} name="udyam" initial={profile.udyam} maxLength={19}/><Select label={t.udyam_category} name="udyamCategory" initial={profile.udyamCategory} required={false} options={[{value:"",label:t.not_applicable},{value:"micro",label:t.micro},{value:"small",label:t.small},{value:"medium",label:t.medium}]}/><Select label={t.default_gst} name="gstDefault" initial={profile.gstDefault} options={[{value:"none",label:t.not_applicable},{value:"18",label:"18%"}]}/></div><p className="muted text-sm">{t.tax_validation_note}</p></section>
 <section className="panel grid gap-4"><h2>{t.billing_bank}</h2>{profile.bankLast4?<div className="master-bank-info"><strong>{profile.bankName} · •••• {profile.bankLast4}</strong><p className="muted text-sm">{profile.branch} · {profile.ifsc}</p></div>:<p className="muted text-sm">{t.no_bank_details}</p>}
 {!keyConfigured&&<p className="status text-sm" data-tone="warning">{t.company_key_required}</p>}
 <label className="master-field">{t.bank_action}<select name="bankAction" value={bankAction} onChange={e=>setBankAction(e.target.value)}><option value="keep">{t.keep_bank}</option><option value="replace" disabled={!keyConfigured}>{t.replace_bank}</option>{profile.bankLast4&&<option value="remove">{t.remove_bank}</option>}</select></label>
 {bankAction==="replace"&&<div className="grid gap-4 md:grid-cols-2"><Field label={t.bank_name} name="bankName" initial={profile.bankName} required maxLength={100}/><Field label={t.bank_branch} name="branch" initial={profile.branch} required maxLength={100}/><Field label={t.ifsc} name="ifsc" initial={profile.ifsc} required maxLength={11}/><Field label={t.account_number} name="accountNumber" required type="password" inputMode="numeric" maxLength={18} minLength={6} pattern="[0-9]{6,18}"/></div>}
 <p className="muted text-sm">{t.bank_privacy}</p></section>
 <div className="flex flex-col gap-3"><Submit pending={pending} t={t} label={t.save_profile}/><Feedback state={state} t={t}/></div></form>;
}
export type ClientValues={id:string;revision:number;name:string;billingAddress:string;stateCode:string;pan:string;gstin:string;contactPerson:string;phone:string;email:string};
export function ClientForm({t,lang,organizationId,client}:{t:T;lang:string;organizationId:string;client?:ClientValues}){
 const [state,submit,pending]=useActionState(saveClient,"");
 return <form action={submit} className="grid gap-4"><input type="hidden" name="organizationId" value={organizationId}/><input type="hidden" name="recordId" value={client?.id??""}/><input type="hidden" name="revision" value={client?.revision??0}/>
 <Field label={t.client_name} name="name" initial={client?.name} required minLength={2} maxLength={120}/><Field label={t.billing_address} name="billingAddress" initial={client?.billingAddress} required minLength={3} maxLength={500} multiline/><TaxFields t={t} lang={lang} values={client??{}}/><div className="grid gap-4 md:grid-cols-3"><Field label={t.contact_person} name="contactPerson" initial={client?.contactPerson} maxLength={120}/><Field label={t.mobile_optional} name="phone" initial={client?.phone} type="tel" pattern="[6-9][0-9]{9}" maxLength={10}/><Field label={t.email_optional} name="email" initial={client?.email} type="email" maxLength={254}/></div><p className="muted text-sm">{t.tax_validation_note}</p><Submit pending={pending} t={t} label={client?t.save:t.create_client}/><Feedback state={state} t={t}/></form>;
}
export type SiteValues={id:string;revision:number;name:string;location:string;clientId:string;startDate:string;contractValuePaise:number|null;status:string;gstApplicable:boolean;clientName:string};
export type ClientChoice={id:string;name:string;archived:boolean};
export function SiteForm({t,organizationId,site,clients,canChooseClient,today}:{t:T;organizationId:string;site?:SiteValues;clients:ClientChoice[];canChooseClient:boolean;today:string}){
 const [state,submit,pending]=useActionState(saveSite,"");
 const options=[{value:"",label:t.internal_site},...clients.filter(c=>!c.archived||c.id===site?.clientId).map(c=>({value:c.id,label:c.name+(c.archived?" ("+t.archived+")":"")}))];
 if(site?.clientId&&!options.some(c=>c.value===site.clientId))options.push({value:site.clientId,label:site.clientName||t.client});
 return <form action={submit} className="grid gap-4"><input type="hidden" name="organizationId" value={organizationId}/><input type="hidden" name="recordId" value={site?.id??""}/><input type="hidden" name="revision" value={site?.revision??0}/>
 <div className="grid gap-4 md:grid-cols-2"><Field label={t.site_name} name="name" initial={site?.name} required minLength={2} maxLength={120}/>
 {canChooseClient?<Select label={t.linked_client} name="clientId" initial={site?.clientId??""} required={false} options={options}/>:<div><input type="hidden" name="clientId" value={site?.clientId??""}/><p className="muted text-sm">{t.linked_client}</p><strong>{site?.clientName||t.internal_site}</strong></div>}
 <div className="md:col-span-2"><Field label={t.site_location} name="location" initial={site?.location} required minLength={3} maxLength={500} multiline/></div>
 <Field label={t.start_date} name="startDate" initial={site?.startDate??today} type="date" required/><Field label={t.contract_value_optional} name="contractValue" initial={site?.contractValuePaise==null?"":String(site.contractValuePaise/100)} inputMode="decimal" maxLength={15}/><Select label={t.status_label} name="status" initial={site?.status??"active"} options={[{value:"active",label:t.active},{value:"on_hold",label:t.on_hold},{value:"completed",label:t.completed}]}/><Select label={t.gst_applicable} name="gstApplicable" initial={String(site?.gstApplicable??false)} options={[{value:"false",label:t.no},{value:"true",label:t.yes}]}/></div><Submit pending={pending} t={t} label={site?t.save:t.create_site}/><Feedback state={state} t={t}/></form>;
}
export function ArchiveForm({t,organizationId,id,revision,archived,kind}:{t:T;organizationId:string;id:string;revision:number;archived:boolean;kind:"client"|"site"}){
 const [state,submit,pending]=useActionState(kind==="client"?setClientArchived:setSiteArchived,"");
 return <form action={submit} className="grid gap-2"><input type="hidden" name="organizationId" value={organizationId}/><input type="hidden" name="recordId" value={id}/><input type="hidden" name="revision" value={revision}/><input type="hidden" name="archived" value={String(!archived)}/><button className="button secondary justify-self-start" disabled={pending}>{pending?t.pending_action:archived?t.restore_record:t.archive_record}</button><Feedback state={state} t={t}/></form>;
}
