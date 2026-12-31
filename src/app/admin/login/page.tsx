import Link from "next/link";
import {HardHat,ShieldCheck} from "lucide-react";
import {getMessages,getLocale} from "@/lib/i18n";
import {setLanguage} from "@/lib/language-action";
import {AdminLoginForm} from "@/components/admin-forms";
export default async function AdminLogin(){
 const [t,lang]=await Promise.all([getMessages(),getLocale()]);
 return <main className="auth-shell"><aside className="auth-aside"><Link href="/" className="brand"><span className="brand-mark"><HardHat size={23}/></span>SiteLedger</Link><div><ShieldCheck size={44} className="mb-5"/><h1>{t.platform_admin}</h1><p className="auth-description">{t.admin_security}</p></div><p className="auth-security">{t.auth_note}</p></aside><section className="auth-main"><header className="auth-top"><Link href="/" className="brand mobile-brand"><span className="brand-mark"><HardHat size={22}/></span>SiteLedger</Link><form action={setLanguage}><button className="button secondary" name="lang" value={lang==="en"?"gu":"en"}>{lang==="en"?"ગુજરાતી":"English"}</button></form></header><section className="auth-card"><h1>{t.admin_login}</h1><p className="muted mt-2 mb-6">{t.admin_security}</p><AdminLoginForm t={t}/><Link className="auth-link block mt-4" href="/login">{t.back_login}</Link></section></section></main>;
}
