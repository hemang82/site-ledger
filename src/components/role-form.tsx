"use client";
import {statusTone} from "@/lib/status-tone";
import {useActionState} from "react";
import {saveRole} from "@/modules/access/actions";
import {delegablePermissions} from "@/modules/access/policy";
import type en from "@/messages/en.json";
const groups:Record<string,string[]>={};
for(const permission of delegablePermissions){const group=permission.split(".")[0];(groups[group]??=[]).push(permission);}
export function RoleForm({t,orgId,role}:{t:typeof en;orgId:string;role?:{id:string;name:string;permissions:string[]}}){
 const [state,submit,pending]=useActionState(saveRole,"");
 return <form action={submit} className="grid gap-4">
  <input type="hidden" name="organizationId" value={orgId}/><input type="hidden" name="roleId" value={role?.id??""}/>
  <label>{t.role_name}<input name="name" required minLength={2} maxLength={80} defaultValue={role?.name}/></label>
  <p className="muted text-sm">{t.worker_scope_note} {t.attendance_role_note}</p><div className="permission-grid">{Object.entries(groups).map(([group,keys])=><fieldset key={group} className="permission-group"><legend>{group.replace("_"," ")}</legend>{keys?.map(p=><label className="permission-option" key={p}><input type="checkbox" name="permissions" value={p} defaultChecked={role?.permissions.includes(p)}/><span>{p.split(".")[1].replace("_"," ")}</span></label>)}</fieldset>)}</div>
  <button className="button justify-self-start" disabled={pending}>{pending?t.pending_action:role?t.save:t.save_role}</button>{state&&<p className="status" data-tone={statusTone(state)} role="status">{t[state as keyof typeof t]??t.role_error}</p>}
 </form>;
}
