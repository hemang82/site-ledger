import {redirect} from "next/navigation";
import {emailAuthEnabled} from "@/modules/auth/email-policy";
import Link from "next/link";
import {AuthForm} from "@/components/auth-form";
import {getMessages} from "@/lib/i18n";
export default async function Forgot(){if(!emailAuthEnabled())redirect("/login");const t=await getMessages();return <section className="auth-card"><h1 className="mb-6">{t.reset}</h1><AuthForm mode="forgot" t={t}/><Link className="auth-link block mt-5" href="/login">{t.back_login}</Link></section>;}
