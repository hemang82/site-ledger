"use client";
import {useActionState} from "react";
import type en from "@/messages/en.json";
import {login,register,resendVerification,verifyEmail} from "@/modules/auth/actions";
type Mode="login"|"register"|"resend"|"verify";
export function AuthForm({mode,t,token}:{mode:Mode;t:typeof en;token?:string}){
  const action={login,register,resend:resendVerification,verify:verifyEmail}[mode];
  const [state,submit,pending]=useActionState(action,"");
  return <form action={submit} className="grid gap-4">
    {mode==="register"&&<><label>{t.name}<input name="name" autoComplete="name" required minLength={2} maxLength={100}/></label><label>{t.company}<input name="company" autoComplete="organization" required minLength={2} maxLength={120}/></label></>}
    {mode!=="verify"&&<label>{t.email}<input type="email" name="email" autoComplete="email" required maxLength={254}/></label>}
    {(mode==="login"||mode==="register")&&<label>{t.password}<input name="password" type="password" autoComplete={mode==="register"?"new-password":"current-password"} required minLength={mode==="register"?12:1} maxLength={128}/></label>}
    {mode==="verify"&&<input type="hidden" name="token" value={token??""}/>}
    <button disabled={pending} className="button" type="submit">{t[{login:"login",register:"register",resend:"resend",verify:"verify"}[mode] as keyof typeof t]}</button>
    {state&&<p className="status" role="status">{t[state as keyof typeof t]??t.unavailable}</p>}
  </form>;
}
