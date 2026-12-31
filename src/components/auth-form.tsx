"use client";
import {statusTone} from "@/lib/status-tone";
import {useActionState,useState} from "react";
import {Eye,EyeOff} from "lucide-react";
import type en from "@/messages/en.json";
import {login,register,resendVerification,verifyEmail} from "@/modules/auth/actions";
import {requestReset,resetPassword} from "@/modules/auth/recovery";
import {acceptOwnerInvite} from "@/modules/platform/onboarding";
import {acceptInvitation} from "@/modules/access/team-actions";
type Mode="login"|"register"|"resend"|"verify"|"forgot"|"reset"|"invite"|"owner_invite";
export function AuthForm({mode,t,token,signedIn=false}:{mode:Mode;t:typeof en;token?:string;signedIn?:boolean}){
 const action={login,register,resend:resendVerification,verify:verifyEmail,forgot:requestReset,reset:resetPassword,invite:acceptInvitation,owner_invite:acceptOwnerInvite}[mode];
 const [state,submit,pending]=useActionState(action,"");
 const [show,setShow]=useState(false);
 const newPassword=mode==="register"||mode==="reset"||(mode==="invite"||mode==="owner_invite");
 const password=mode==="verify"||mode==="login"||mode==="register"||mode==="reset"||((mode==="invite"||mode==="owner_invite")&&!signedIn);
 return <form action={submit} className="grid gap-4">
  {(mode==="register"||((mode==="invite"||mode==="owner_invite")&&!signedIn))&&<label>{t.name}<input name="name" autoComplete="name" required minLength={2} maxLength={100}/></label>}
  {mode==="register"&&<label>{t.company}<input name="company" autoComplete="organization" required minLength={2} maxLength={120}/></label>}
  {["login","register","resend","forgot"].includes(mode)&&<label>{t.email}<input type="email" name="email" autoComplete="email" required maxLength={254} placeholder="name@company.com"/></label>}
  {password&&<label>{t.password}<span className="password-field"><input name="password" type={show?"text":"password"} autoComplete={newPassword?"new-password":"current-password"} required minLength={newPassword?12:1} maxLength={128}/><button type="button" className="password-toggle" aria-label={show?"Hide password":"Show password"} onClick={()=>setShow(!show)}>{show?<EyeOff size={18}/>:<Eye size={18}/>}</button></span>{newPassword&&<small className="muted font-normal">12–128 characters</small>}</label>}
  {mode==="reset"&&<label>{t.confirm}<input name="confirm" type="password" autoComplete="new-password" required minLength={12} maxLength={128}/></label>}
  {["verify","reset","invite","owner_invite"].includes(mode)&&<input type="hidden" name="token" value={token??""}/>}
  <button disabled={pending} className="button" type="submit">{pending?t.pending_action:t[{login:"login",register:"register",resend:"resend",verify:"verify",forgot:"send_reset",reset:"reset",invite:"accept_invite",owner_invite:"accept_company"}[mode] as keyof typeof t]}</button>
  {state&&<p className="status" data-tone={statusTone(state)} role="status">{t[state as keyof typeof t]??t.unavailable}</p>}
 </form>;
}
