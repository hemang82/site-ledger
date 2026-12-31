import {AuthForm} from "@/components/auth-form";
import {getMessages} from "@/lib/i18n";
export default async function Verify({searchParams}:{searchParams:Promise<{token?:string}>}){const t=await getMessages();const {token}=await searchParams;return <section className="panel form"><h2>{t.verify}</h2><AuthForm mode="verify" t={t} token={typeof token==="string"?token:""}/></section>;}
