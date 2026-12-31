import Link from "next/link";
import {AuthForm} from "@/components/auth-form";
import {getMessages} from "@/lib/i18n";
export default async function Register(){const t=await getMessages();return <section className="auth-card"><h1>{t.register}</h1><p className="muted mt-2 mb-6">{t.register_desc}</p><AuthForm mode="register" t={t}/><Link className="auth-link block mt-5" href="/login">{t.login}</Link></section>;}
