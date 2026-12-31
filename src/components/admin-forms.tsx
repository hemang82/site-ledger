"use client";
import {useActionState} from "react";
import {adminLogin} from "@/modules/platform/admin-auth";
import {inviteCompanyOwner,revokeOwnerInvite} from "@/modules/platform/onboarding";
import {statusTone} from "@/lib/status-tone";
import type en from "@/messages/en.json";
type T=typeof en;
function Feedback({state,t}:{state:string;t:T}){return state?<p className="status" data-tone={statusTone(state)} role="status">{t[state as keyof T]??t.unavailable}</p>:null;}
export function AdminLoginForm({t}:{t:T}){
 const [state,submit,pending]=useActionState(adminLogin,"");
 return <form action={submit} className="grid gap-4"><label>{t.email}<input name="email" type="email" required autoComplete="email" maxLength={254}/></label><label>{t.password}<input name="password" type="password" required autoComplete="current-password" maxLength={128}/></label><label>{t.authenticator_code}<input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required/></label><button className="button" disabled={pending}>{pending?t.pending_action:t.login}</button><Feedback state={state} t={t}/></form>;
}
export function CompanyInviteForm({t}:{t:T}){
 const [state,submit,pending]=useActionState(inviteCompanyOwner,"");
 return <form action={submit} className="grid gap-4"><div className="grid gap-4 md:grid-cols-2"><label>{t.company}<input name="company" required minLength={2} maxLength={120}/></label><label>{t.owner_email}<input name="email" type="email" required maxLength={254}/></label></div><button className="button justify-self-start" disabled={pending}>{pending?t.pending_action:t.invite_owner}</button><Feedback state={state} t={t}/></form>;
}
export function OwnerRevokeForm({t,id}:{t:T;id:string}){
 const [state,submit,pending]=useActionState(revokeOwnerInvite,"");
 return <form action={submit} className="grid gap-2"><input type="hidden" name="invitationId" value={id}/><button className="button secondary" disabled={pending}>{t.revoke}</button><Feedback state={state} t={t}/></form>;
}
