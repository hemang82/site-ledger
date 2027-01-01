import {randomUUID} from "node:crypto";
import {canListAccounts,canListLedger,financeAnchor} from "@/modules/finance/access";
import {accountOptions,financeSites,categoryOptions} from "@/modules/finance/read";
import {exactMoney} from "@/modules/attendance/policy";
import {EntryForm} from "@/components/finance-forms";
import Link from "next/link";
import {MapPinned,ContactRound,Building2,UserRound,ClipboardCheck} from "lucide-react";
import {getMessages} from "@/lib/i18n";
import {requireTenant,hasPermission} from "@/modules/auth/session";
import {WorkspaceOverview} from "@/components/workspace-overview";
import {CompanyProfile,Client,Site} from "@/modules/masters/models";
import {canListWorkers,workerScope} from "@/modules/labor/access";
import {Worker} from "@/modules/labor/models";
import {Attendance} from "@/modules/attendance/models";
import {canListAttendance,attendanceScope} from "@/modules/attendance/access";
import {indiaToday} from "@/modules/billing/read";
import {canListSites,siteScope} from "@/modules/masters/access";
export default async function Workspace(){
 const [t,ctx]=await Promise.all([getMessages(),requireTenant()]);
 const showAttendance=canListAttendance(ctx),showWorkers=canListWorkers(ctx),showSites=canListSites(ctx),showClients=hasPermission(ctx,"clients.view");
 const [sites,clients,profile,workers,marks]=await Promise.all([showSites?Site.countDocuments({...siteScope(ctx),archived:false}):null,showClients?Client.countDocuments({organizationId:ctx.organization._id,archived:false}):null,ctx.owner?CompanyProfile.exists({organizationId:ctx.organization._id}):null,showWorkers?Worker.countDocuments({...workerScope(ctx),active:true}):null,showAttendance?Attendance.countDocuments({...attendanceScope(ctx),date:indiaToday()}):null]);
 const showFinance=canListAccounts(ctx),canQuick=canListLedger(ctx)&&hasPermission(ctx,"ledger.post",financeAnchor(ctx));
 const [accounts,financeSiteList,categories]=await Promise.all([showFinance?accountOptions(ctx):[],canQuick?financeSites(ctx):[],canQuick?categoryOptions(ctx):[]]);
 const writable=accounts.filter(a=>a.active&&hasPermission(ctx,"ledger.post",a.siteId||undefined));
 return <div className="grid gap-6"><WorkspaceOverview t={t} company={ctx.organization.name} user={ctx.user.name} email={ctx.user.email} status={ctx.organization.status} owner={ctx.owner}/>
 {(showAttendance||showSites||showClients||showWorkers||ctx.owner)&&<section><h2 className="mb-3">{t.masters_overview}</h2><div className="grid gap-4 grid-cols-2 lg:grid-cols-3">{showAttendance&&<Link className="panel min-w-0" href="/workspace/attendance"><span className="metric-icon mb-3"><ClipboardCheck size={22}/></span><p className="muted text-sm">{t.attendance_today} · {t.attendance}</p><strong className="text-3xl tabular-nums">{marks}</strong></Link>}{showSites&&<Link className="panel min-w-0" href="/workspace/sites"><span className="metric-icon mb-3"><MapPinned size={22}/></span><p className="muted text-sm">{t.current_sites}</p><strong className="text-3xl tabular-nums">{sites}</strong></Link>}{showWorkers&&<Link className="panel min-w-0" href="/workspace/workers"><span className="metric-icon mb-3"><UserRound size={22}/></span><p className="muted text-sm">{t.active_workers}</p><strong className="text-3xl tabular-nums">{workers}</strong></Link>}{showClients&&<Link className="panel min-w-0" href="/workspace/clients"><span className="metric-icon mb-3"><ContactRound size={22}/></span><p className="muted text-sm">{t.active_clients}</p><strong className="text-3xl tabular-nums">{clients}</strong></Link>}{ctx.owner&&<Link className="panel min-w-0" href="/workspace/company"><span className="metric-icon mb-3"><Building2 size={22}/></span><p className="muted text-sm">{t.company_profile}</p><span className="state-chip mt-2" data-tone={profile?"success":"warning"}>{profile?t.profile_configured:t.profile_incomplete}</span></Link>}</div></section>}{showFinance&&<section className="grid gap-3"><div className="page-heading"><h2>{t.finance_accounts}</h2><Link className="button secondary" href="/workspace/accounts">{t.finance_accounts}</Link></div><div className="grid gap-3 grid-cols-2 lg:grid-cols-3">{accounts.filter(a=>a.active).slice(0,6).map(a=><Link key={a.id} href={canListLedger(ctx)?"/workspace/ledger?account="+a.id:"/workspace/accounts"} className="panel min-w-0"><p className="muted text-sm break-words">{a.name}</p><strong className="text-xl tabular-nums break-all">{exactMoney(a.balance)}</strong></Link>)}</div>{canQuick&&writable.length>0&&<details className="panel master-details"><summary className="cursor-pointer font-semibold text-brand">{t.finance_quick_entry}</summary><div className="mt-4"><EntryForm t={t} organizationId={String(ctx.organization._id)} today={indiaToday()} accounts={writable} sites={financeSiteList.filter(s=>!s.archived&&hasPermission(ctx,"ledger.post",s.id))} categories={categories} creationKey={randomUUID()} allowGlobal={hasPermission(ctx,"ledger.post")} quick/></div></details>}</section>}</div>;
}
