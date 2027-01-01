import {redirect} from "next/navigation";
import {emailAuthEnabled} from "@/modules/auth/email-policy";
import Link from "next/link";
import {AuthForm} from "@/components/auth-form";
import {getMessages} from "@/lib/i18n";
import {getViewer} from "@/modules/auth/session";
export default async function AcceptCompany({searchParams}:{searchParams:Promise<{token?:string}>}){if(!emailAuthEnabled())redirect("/login");
 const [t,viewer,{token}]=await Promise.all([getMessages(),getViewer(),searchParams]);
 return <section className="auth-card"><h1>{t.accept_company}</h1><p className="muted my-5">{t.invite_help}</p>{viewer&&<p className="status mb-4">{viewer.email}</p>}<AuthForm mode="owner_invite" t={t} token={typeof token==="string"?token:""} signedIn={!!viewer}/><Link className="auth-link block mt-4" href="/login">{t.login}</Link></section>;
}
