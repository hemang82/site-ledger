import {redirect} from "next/navigation";
import {emailAuthEnabled} from "@/modules/auth/email-policy";
import {AuthForm} from "@/components/auth-form";
import {getMessages} from "@/lib/i18n";
export default async function Verify({searchParams}:{searchParams:Promise<{token?:string}>}){if(!emailAuthEnabled())redirect("/login");const t=await getMessages();const {token}=await searchParams;return <section className="auth-card"><h1 className="mb-6">{t.verify}</h1><AuthForm mode="verify" t={t} token={typeof token==="string"?token:""}/></section>;}
