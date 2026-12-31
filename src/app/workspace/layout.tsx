import Link from "next/link";
import {getMessages,getLocale} from "@/lib/i18n";
import {setLanguage} from "@/lib/language-action";
import {logout} from "@/modules/auth/actions";
import {requireTenant,hasPermission} from "@/modules/auth/session";
export default async function WorkspaceLayout({children}:{children:React.ReactNode}){
 const [t,lang,ctx]=await Promise.all([getMessages(),getLocale(),requireTenant()]);
 return <><header className="topbar"><Link href="/workspace" className="brand">SiteLedger</Link><nav className="flex flex-wrap gap-2 items-center"><Link href="/workspace">{t.workspace}</Link>{hasPermission(ctx,"roles.manage")&&<Link href="/workspace/roles">{t.roles}</Link>}<form action={setLanguage}><button className="button secondary" name="lang" value={lang==="en"?"gu":"en"}>{lang==="en"?"ગુજરાતી":"English"}</button></form><form action={logout}><button className="button secondary">{t.logout}</button></form></nav></header><main className="shell">{children}</main></>;
}
