import Link from "next/link";
import {HardHat,ShieldCheck,Users,Wallet,ClipboardList} from "lucide-react";
import {getMessages,getLocale} from "@/lib/i18n";
import {setLanguage} from "@/lib/language-action";
export default async function AuthLayout({children}:{children:React.ReactNode}){
 const [t,lang]=await Promise.all([getMessages(),getLocale()]);
 return <main className="auth-shell"><aside className="auth-aside"><Link href="/" className="brand"><span className="brand-mark"><HardHat size={23}/></span>SiteLedger</Link><div><h1>{t.one_place}</h1><p className="auth-description">{t.intro}</p><div className="auth-features">{[[Users,t.labor],[Wallet,t.ledger],[ClipboardList,t.billing]].map(([Icon,label],i)=>{const I=Icon as typeof Users;return <div key={i}><I size={20}/><span>{String(label)}</span></div>})}</div></div><div className="auth-security"><ShieldCheck size={20}/><span>{t.auth_note}</span></div></aside><section className="auth-main"><header className="auth-top"><Link className="brand mobile-brand" href="/"><span className="brand-mark"><HardHat size={22}/></span>SiteLedger</Link><form action={setLanguage}><button className="button secondary" name="lang" value={lang==="en"?"gu":"en"}>{lang==="en"?"ગુજરાતી":"English"}</button></form></header>{children}</section></main>;
}
