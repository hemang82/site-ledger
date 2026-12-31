import Link from "next/link";
import {HardHat,LayoutDashboard,Building2,LogOut,Globe} from "lucide-react";
import {requirePlatformAdmin} from "@/modules/platform/guard";
import {getLocale,getMessages} from "@/lib/i18n";
import {setLanguage} from "@/lib/language-action";
import {logout} from "@/modules/auth/actions";
import {WorkspaceNavLink} from "@/components/workspace-nav-link";
export default async function AdminLayout({children}:{children:React.ReactNode}){
 const [admin,t,lang]=await Promise.all([requirePlatformAdmin(),getMessages(),getLocale()]);
 const links=[{href:"/admin",label:t.overview,Icon:LayoutDashboard},{href:"/admin/companies",label:t.companies,Icon:Building2}];
 return <div className="workspace-shell"><aside className="workspace-sidebar"><Link href="/admin" className="brand sidebar-brand"><span className="brand-mark"><HardHat size={22}/></span>SiteLedger</Link><div className="workspace-company"><Building2 size={20}/><strong>{t.platform_admin}</strong></div><nav className="workspace-nav" aria-label={t.platform_admin}>{links.map(({href,label,Icon})=><WorkspaceNavLink key={href} href={href}><Icon size={19}/>{label}</WorkspaceNavLink>)}</nav><div className="sidebar-footer"><div className="avatar">{admin.name.slice(0,1)}</div><div className="min-w-0"><strong className="block truncate">{admin.name}</strong><span>{t.platform_admin}</span></div></div></aside><div className="workspace-body"><header className="workspace-top"><Link className="brand mobile-brand" href="/admin"><span className="brand-mark"><HardHat size={22}/></span>SiteLedger</Link><strong className="breadcrumb">{t.platform_admin}</strong><div className="workspace-controls"><form action={setLanguage}><button className="button secondary" name="lang" value={lang==="en"?"gu":"en"}><Globe size={16}/>{lang==="en"?"ગુજરાતી":"English"}</button></form><form action={logout}><button className="button secondary" aria-label={t.logout}><LogOut size={16}/><span className="logout-label">{t.logout}</span></button></form></div></header><main className="workspace-content">{children}</main></div><nav className="mobile-nav" aria-label={t.platform_admin}>{links.map(({href,label,Icon})=><WorkspaceNavLink key={href} href={href}><Icon size={20}/><span>{label}</span></WorkspaceNavLink>)}</nav></div>;
}
