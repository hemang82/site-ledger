import Link from "next/link";
import {WorkspaceNavLink} from "./workspace-nav-link";
import {HardHat,LayoutDashboard,Users,ShieldCheck,Building2,LogOut,Globe,ChevronDown,CalendarClock,MapPinned,ContactRound,Settings,Menu,UserRound,Wrench,BriefcaseBusiness,ClipboardCheck,WalletCards,BookOpen,HandCoins} from "lucide-react";
import type en from "@/messages/en.json";
import {logout} from "@/modules/auth/actions";
import {setLanguage} from "@/lib/language-action";
import {switchWorkspace} from "@/modules/access/tenancy";
type Props={t:typeof en;lang:string;company:string;user:string;email?:string;owner:boolean;canViewAccounts?:boolean;canViewLedger?:boolean;canViewPayroll?:boolean;canViewTeam?:boolean;canViewAttendance?:boolean;canViewWorkers?:boolean;canViewLaborDirectory?:boolean;canViewSites?:boolean;canViewClients?:boolean;organizationId?:string;workspaces?:{id:string;name:string}[];preview?:boolean;children:React.ReactNode};
export function WorkspaceShell({t,lang,company,user,email,owner,canViewAccounts,canViewLedger,canViewPayroll,canViewTeam,canViewAttendance,canViewWorkers,canViewLaborDirectory,canViewSites,canViewClients,organizationId,workspaces=[],preview,children}:Props){
 const root=preview?"/preview":"/workspace";
 const links=[{href:root,label:t.overview,Icon:LayoutDashboard},...((owner||canViewAttendance)&&!preview?[{href:root+"/attendance",label:t.attendance,Icon:ClipboardCheck,WalletCards,BookOpen,HandCoins}]:[]),...((owner||canViewLedger)&&!preview?[{href:root+"/ledger",label:t.finance_ledger,Icon:BookOpen}]:[]),...((owner||canViewPayroll)&&!preview?[{href:root+"/payroll",label:t.finance_payroll,Icon:HandCoins}]:[]),...((owner||canViewAccounts)&&!preview?[{href:root+"/accounts",label:t.finance_accounts,Icon:WalletCards}]:[]),...((owner||canViewSites)&&!preview?[{href:root+"/sites",label:t.sites,Icon:MapPinned}]:[]),...((owner||canViewWorkers)&&!preview?[{href:root+"/workers",label:t.workers,Icon:UserRound}]:[]),...((owner||canViewClients)&&!preview?[{href:root+"/clients",label:t.clients,Icon:ContactRound}]:[]),...((owner||canViewTeam)&&!preview?[{href:root+"/team",label:t.team,Icon:Users}]:[]),...((owner||canViewLaborDirectory)&&!preview?[{href:root+"/contractors",label:t.contractors,Icon:BriefcaseBusiness},{href:root+"/trades",label:t.trades,Icon:Wrench}]:[]),...(owner&&!preview?[{href:root+"/roles",label:t.roles,Icon:ShieldCheck},{href:root+"/subscription",label:t.subscriptions,Icon:CalendarClock},{href:root+"/company",label:t.company_profile,Icon:Settings}]:[])];
 return <div className="workspace-shell">
  <aside className="workspace-sidebar"><Link className="brand sidebar-brand" href={root}><span className="brand-mark"><HardHat size={22}/></span> SiteLedger</Link>
   <div className="workspace-company"><Building2 size={20}/><div className="min-w-0"><strong className="block truncate">{company}</strong><span>{owner?t.owner:t.member}</span></div></div>
   <nav aria-label={t.workspace} className="workspace-nav">{links.map(({href,label,Icon})=><WorkspaceNavLink key={href} href={href}><Icon size={19}/>{label}</WorkspaceNavLink>)}</nav>
   <div className="sidebar-footer"><div className="avatar">{user.slice(0,1).toUpperCase()}</div><div className="min-w-0"><strong className="block truncate">{user}</strong>{email&&<span className="block truncate">{email}</span>}</div></div>
  </aside>
  <div className="workspace-body"><header className="workspace-top"><Link className="brand mobile-brand" href={root}><span className="brand-mark"><HardHat size={22}/></span>SiteLedger</Link><span className="breadcrumb">{t.workspace} / <strong>{company}</strong></span><div className="workspace-controls">
   {!preview&&<details className="workspace-mobile-menu"><summary className="button secondary" aria-label={t.mobile_menu}><Menu size={17}/><span>{t.mobile_menu}</span></summary><nav aria-label={t.mobile_menu}>{links.map(({href,label,Icon})=><WorkspaceNavLink key={href} href={href}><Icon size={18}/>{label}</WorkspaceNavLink>)}</nav></details>}
   {!preview&&workspaces.length>1&&<form action={switchWorkspace} className="switch-form"><label className="sr-only" htmlFor="workspace-switch">{t.workspace_select}</label><select id="workspace-switch" name="organizationId" defaultValue={organizationId}>{workspaces.map(w=><option key={w.id} value={w.id}>{w.name}</option>)}</select><button className="button secondary" aria-label={t.workspace_select}><ChevronDown size={17}/></button></form>}
   <form action={setLanguage}><button className="button secondary" name="lang" value={lang==="en"?"gu":"en"}><Globe size={16}/>{lang==="en"?"ગુજરાતી":"English"}</button></form>
   {preview?<Link className="button" href="/login">{t.login}</Link>:<form action={logout}><button className="button secondary"><LogOut size={16}/><span className="logout-label">{t.logout}</span></button></form>}
  </div></header><main className="workspace-content">{children}</main></div>
  <nav className="mobile-nav" aria-label={t.workspace}>{links.slice(0,4).map(({href,label,Icon})=><WorkspaceNavLink key={href} href={href}><Icon size={20}/><span>{label}</span></WorkspaceNavLink>)}</nav>
 </div>;
}
