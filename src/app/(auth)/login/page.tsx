import Link from "next/link";
import {AuthForm} from "@/components/auth-form";
import {getMessages} from "@/lib/i18n";
export default async function Login({searchParams}:{searchParams:Promise<{verified?:string;reset?:string}>}){
 const t=await getMessages();const {verified,reset}=await searchParams;
 return <section className="auth-card"><h1>{t.login}</h1><p className="muted mt-2 mb-7">{t.sign_in_desc}</p>{verified==="1"&&<p className="status mb-4" data-tone="success">{t.verified}</p>}{reset==="1"&&<p className="status mb-4" data-tone="success">{t.reset_success}</p>}<AuthForm mode="login" t={t}/><div className="flex justify-between flex-wrap gap-3 mt-4"><Link className="auth-link" href="/forgot-password">{t.forgot}</Link><Link className="auth-link" href="/register">{t.register}</Link></div><details className="mt-6"><summary className="muted cursor-pointer">{t.resend}</summary><div className="mt-3"><AuthForm mode="resend" t={t}/></div></details></section>;
}
