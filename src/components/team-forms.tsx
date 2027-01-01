"use client";
import {statusTone} from "@/lib/status-tone";
import {useActionState,useState} from "react";
import {inviteMember,updateMember,revokeInvite} from "@/modules/access/team-actions";
import type en from "@/messages/en.json";
type Role={id:string;name:string};
type T=typeof en;
function Feedback({state,t}:{state:string;t:T}){return state?<p className="status text-sm" data-tone={statusTone(state)} role="status">{t[state as keyof T]??t.team_error}</p>:null;}
function RoleSelect({roles,t,selected}:{roles:Role[];t:T;selected?:string}){return <label>{t.role}<select name="roleId" required defaultValue={selected??""}><option value="" disabled>{t.role}</option>{roles.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></label>;}
export function InviteForm({roles,orgId,t}:{roles:Role[];orgId:string;t:T}){
 const [state,submit,pending]=useActionState(inviteMember,"");
 return <form action={submit} className="grid gap-3"><input type="hidden" name="organizationId" value={orgId}/><div className="grid sm:grid-cols-2 gap-3"><label>{t.email}<input name="email" type="email" required maxLength={254}/></label><RoleSelect roles={roles} t={t}/></div><p className="muted text-sm">{t.all_sites}</p><button className="button justify-self-start" disabled={pending||!roles.length}>{pending?t.pending_action:t.invite}</button><Feedback state={state} t={t}/></form>;
}
export function MemberForm({roles,orgId,t,member,sites}:{roles:Role[];orgId:string;t:T;member:{id:string;roleId:string;status:string;siteAccess:string;assignedSiteIds:string[]};sites:{id:string;name:string;archived:boolean}[]}){
 const [state,submit,pending]=useActionState(updateMember,"");
 const [scope,setScope]=useState(member.siteAccess==="all"?"all":"assigned");
 const [selected,setSelected]=useState(member.assignedSiteIds);
 const [search,setSearch]=useState("");
 const filtered=sites.filter(s=>s.name.toLowerCase().includes(search.toLowerCase()));
 return <form action={submit} className="grid gap-3 pt-3"><input type="hidden" name="organizationId" value={orgId}/><input type="hidden" name="memberId" value={member.id}/><div className="grid sm:grid-cols-2 gap-3"><RoleSelect roles={roles} t={t} selected={member.roleId}/><label>{t.status_label}<select name="status" defaultValue={member.status}><option value="active">{t.active}</option><option value="inactive">{t.inactive}</option></select></label></div>
 <label>{t.site_scope}<select name="siteAccess" value={scope} onChange={e=>setScope(e.target.value)}><option value="all">{t.all_site_scope}</option><option value="assigned">{t.assigned_scope}</option></select></label>
 {scope==="assigned"&&<fieldset className="permission-group grid gap-2"><legend>{t.assign_sites} · {selected.length}</legend><p className="muted text-sm">{t.assigned_scope_note}</p>{sites.length?<><label className="text-sm">{t.search_site}<input value={search} onChange={e=>setSearch(e.target.value)} maxLength={120}/></label><div className="site-assignment-list">{filtered.map(s=><label className="permission-option" key={s.id}><input type="checkbox" checked={selected.includes(s.id)} onChange={e=>setSelected(values=>e.target.checked?[...values,s.id]:values.filter(v=>v!==s.id))}/><span className="break-words min-w-0">{s.name}{s.archived?" ("+t.archived+")":""}</span></label>)}</div>{selected.map(id=><input key={id} type="hidden" name="assignedSiteIds" value={id}/>)}</>:<p className="muted">{t.no_assignable_sites}</p>}</fieldset>}
 <button className="button justify-self-start" disabled={pending}>{pending?t.pending_action:t.save}</button><Feedback state={state} t={t}/></form>;
}
export function RevokeForm({orgId,t,id}:{orgId:string;t:T;id:string}){
 const [state,submit,pending]=useActionState(revokeInvite,"");
 return <form action={submit} className="grid gap-2"><input type="hidden" name="organizationId" value={orgId}/><input type="hidden" name="invitationId" value={id}/><button className="button secondary" disabled={pending}>{t.revoke}</button><Feedback state={state} t={t}/></form>;
}
