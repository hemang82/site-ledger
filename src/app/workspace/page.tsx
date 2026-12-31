import {getMessages} from "@/lib/i18n";
import {requireTenant} from "@/modules/auth/session";
import {WorkspaceOverview} from "@/components/workspace-overview";
export default async function Workspace(){
 const [t,ctx]=await Promise.all([getMessages(),requireTenant()]);
 return <WorkspaceOverview t={t} company={ctx.organization.name} user={ctx.user.name} email={ctx.user.email} status={ctx.organization.status} owner={ctx.owner}/>;
}
