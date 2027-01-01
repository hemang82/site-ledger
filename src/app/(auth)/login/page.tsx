import Link from "next/link";
import {AuthForm} from "@/components/auth-form";
import {getMessages} from "@/lib/i18n";
import {emailAuthEnabled} from "@/modules/auth/email-policy";

export default async function Login({searchParams}:{searchParams:Promise<{registered?:string;verified?:string;reset?:string}>}){
 const t=await getMessages();
 const {registered,verified,reset}=await searchParams;
 const emailEnabled=emailAuthEnabled();
 return <section className="auth-card"><h1>{t.login}</h1><p className="muted mt-2 mb-7">{t.sign_in_desc}</p>
 {!emailEnabled&&registered==="1"&&<p className="status mb-4" data-tone="success" role="status">{t.registration_success}</p>}
 {emailEnabled&&verified==="1"&&<p className="status mb-4" data-tone="success">{t.verified}</p>}
 {emailEnabled&&reset==="1"&&<p className="status mb-4" data-tone="success">{t.reset_success}</p>}
 <AuthForm mode="login" t={t}/>
 <div className="flex justify-between flex-wrap gap-3 mt-4">{emailEnabled&&<Link className="auth-link" href="/forgot-password">{t.forgot}</Link>}<Link className="auth-link" href="/register">{t.register}</Link></div>
 {emailEnabled&&<details className="mt-6"><summary className="muted cursor-pointer">{t.resend}</summary><div className="mt-3"><AuthForm mode="resend" t={t}/></div></details>}
 </section>;
}
