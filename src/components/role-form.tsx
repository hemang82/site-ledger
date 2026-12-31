"use client";
import {useActionState} from "react";
import {createRole} from "@/modules/access/actions";
import {permissions} from "@/modules/access/policy";
import type en from "@/messages/en.json";
export function RoleForm({t}:{t:typeof en}){
 const [state,submit,pending]=useActionState(createRole,"");
 return <form action={submit} className="grid gap-4"><label>{t.role_name}<input name="name" required minLength={2} maxLength={80}/></label><fieldset className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3"><legend className="sr-only">{t.roles}</legend>{permissions.map(p=><label className="flex items-center gap-2 min-h-11 font-normal" key={p}><input type="checkbox" name="permissions" value={p}/>{p}</label>)}</fieldset><button className="button" disabled={pending}>{t.save_role}</button>{state&&<p className="status" role="status">{t[state as keyof typeof t]??t.role_error}</p>}</form>;
}
