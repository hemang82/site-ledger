import {getMessages,getLocale} from "@/lib/i18n";
import {requireTenant,listWorkspaces,hasPermission} from "@/modules/auth/session";
import {canListAttendance} from "@/modules/attendance/access";
import {canListWorkers} from "@/modules/labor/access";
import {canListSites} from "@/modules/masters/access";
import {canListAccounts,canListLedger,canListPayroll} from "@/modules/finance/access";
import {WorkspaceShell} from "@/components/workspace-shell";
export default async function WorkspaceLayout({children}:{children:React.ReactNode}){
 const [t,lang,ctx]=await Promise.all([getMessages(),getLocale(),requireTenant()]);
 const orgs=await listWorkspaces(String(ctx.user._id));
 return <WorkspaceShell t={t} lang={lang} company={ctx.organization.name} user={ctx.user.name} email={ctx.user.email} owner={ctx.owner} canViewAccounts={canListAccounts(ctx)} canViewLedger={canListLedger(ctx)} canViewPayroll={canListPayroll(ctx)} canViewAttendance={canListAttendance(ctx)} canViewWorkers={canListWorkers(ctx)} canViewLaborDirectory={hasPermission(ctx,"workers.view")} canViewTeam={hasPermission(ctx,"team.view")} canViewSites={canListSites(ctx)} canViewClients={hasPermission(ctx,"clients.view")} organizationId={String(ctx.organization._id)} workspaces={orgs.map(o=>({id:String(o._id),name:o.name}))}>{children}</WorkspaceShell>;
}
