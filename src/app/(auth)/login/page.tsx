import Link from "next/link";
import {AuthForm} from "@/components/auth-form";
import {getMessages} from "@/lib/i18n";
export default async function Login({searchParams}:{searchParams:Promise<{verified?:string}>}){
 const t=await getMessages();const {verified}=await searchParams;
 return <section className="panel form"><h2>{t.login}</h2>{verified==="1"&&<p className="status">{t.verified}</p>}<AuthForm mode="login" t={t}/><Link className="auth-link" href="/register">{t.register}</Link><details><summary>{t.resend}</summary><div className="mt-3"><AuthForm mode="resend" t={t}/></div></details></section>;
}
