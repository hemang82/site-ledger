import Link from "next/link";
import {HardHat} from "lucide-react";
import {getLocale,getMessages} from "@/lib/i18n";
import {setLanguage} from "@/lib/language-action";
export async function Header(){
  const [lang,t]=await Promise.all([getLocale(),getMessages()]);
  return <header className="topbar"><Link href="/" className="brand"><span className="brand-mark"><HardHat size={22}/></span>SiteLedger</Link><nav aria-label="Main" className="flex items-center gap-3"><form action={setLanguage}><button className="button secondary" name="lang" value={lang==="en"?"gu":"en"}>{lang==="en"?"ગુજરાતી":"English"}</button></form><Link className="button" href="/login">{t.login}</Link></nav></header>;
}
