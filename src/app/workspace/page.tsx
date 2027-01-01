import Link from "next/link";
import {MapPinned,ContactRound,Building2} from "lucide-react";
import {getMessages} from "@/lib/i18n";
import {requireTenant,hasPermission} from "@/modules/auth/session";
import {WorkspaceOverview} from "@/components/workspace-overview";
import {CompanyProfile,Client,Site} from "@/modules/masters/models";
import {canListSites,siteScope} from "@/modules/masters/access";
export default async function Workspace(){
 const [t,ctx]=await Promise.all([getMessages(),requireTenant()]);
 const showSites=canListSites(ctx),showClients=hasPermission(ctx,"clients.view");
 const [sites,clients,profile]=await Promise.all([showSites?Site.countDocuments({...siteScope(ctx),archived:false}):null,showClients?Client.countDocuments({organizationId:ctx.organization._id,archived:false}):null,ctx.owner?CompanyProfile.exists({organizationId:ctx.organization._id}):null]);
 return <div className="grid gap-6"><WorkspaceOverview t={t} company={ctx.organization.name} user={ctx.user.name} email={ctx.user.email} status={ctx.organization.status} owner={ctx.owner}/>
 {(showSites||showClients||ctx.owner)&&<section><h2 className="mb-3">{t.masters_overview}</h2><div className="grid gap-4 grid-cols-2 lg:grid-cols-3">{showSites&&<Link className="panel min-w-0" href="/workspace/sites"><span className="metric-icon mb-3"><MapPinned size={22}/></span><p className="muted text-sm">{t.current_sites}</p><strong className="text-3xl tabular-nums">{sites}</strong></Link>}{showClients&&<Link className="panel min-w-0" href="/workspace/clients"><span className="metric-icon mb-3"><ContactRound size={22}/></span><p className="muted text-sm">{t.active_clients}</p><strong className="text-3xl tabular-nums">{clients}</strong></Link>}{ctx.owner&&<Link className="panel min-w-0" href="/workspace/company"><span className="metric-icon mb-3"><Building2 size={22}/></span><p className="muted text-sm">{t.company_profile}</p><span className="state-chip mt-2" data-tone={profile?"success":"warning"}>{profile?t.profile_configured:t.profile_incomplete}</span></Link>}</div></section>}</div>;
}
