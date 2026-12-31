import Link from "next/link";
import {AuthForm} from "@/components/auth-form";
import {getMessages} from "@/lib/i18n";
export default async function Register(){const t=await getMessages();return <section className="panel form"><h2>{t.register}</h2><AuthForm mode="register" t={t}/><Link className="auth-link" href="/login">{t.login}</Link></section>;}
