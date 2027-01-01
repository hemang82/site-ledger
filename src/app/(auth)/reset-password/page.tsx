import {redirect} from "next/navigation";
import {emailAuthEnabled} from "@/modules/auth/email-policy";
import Link from "next/link";
import {AuthForm} from "@/components/auth-form";
import {getMessages} from "@/lib/i18n";
export default async function Reset({searchParams}:{searchParams:Promise<{token?:string}>}){if(!emailAuthEnabled())redirect("/login");const t=await getMessages();const {token}=await searchParams;return <section className="auth-card"><h1 className="mb-6">{t.reset}</h1><AuthForm mode="reset" t={t} token={typeof token==="string"?token:""}/><Link className="auth-link block mt-5" href="/login">{t.back_login}</Link></section>;}
