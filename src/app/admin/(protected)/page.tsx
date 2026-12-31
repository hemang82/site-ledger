import Link from "next/link";
import {Building2,CheckCircle2,Clock} from "lucide-react";
import {requirePlatformAdmin} from "@/modules/platform/guard";
import {getMessages} from "@/lib/i18n";
import {Organization} from "@/modules/auth/models";
import {OwnerInvite} from "@/modules/platform/models";
export default async function AdminOverview(){
 const [admin,t]=await Promise.all([requirePlatformAdmin(),getMessages()]);
 const [companies,active,pending]=await Promise.all([Organization.countDocuments(),Organization.countDocuments({status:"active"}),OwnerInvite.countDocuments({expiresAt:{$gt:new Date()}})]);
 return <div className="grid gap-5"><div className="page-heading"><div><h1>{t.platform_admin}</h1><p className="muted">{admin.name}</p></div></div><section className="grid gap-4 sm:grid-cols-3">{[{title:t.companies,value:companies,Icon:Building2},{title:t.active_status,value:active,Icon:CheckCircle2},{title:t.pending_invites,value:pending,Icon:Clock}].map(({title,value,Icon})=><article key={title} className="panel"><span className="metric-icon mb-3"><Icon size={22}/></span><p className="muted">{title}</p><p className="text-3xl font-bold mt-1">{value}</p></article>)}</section><section className="panel"><h2>{t.company_setup}</h2><p className="muted mt-2">{t.company_onboarding_desc}</p><Link className="button mt-4" href="/admin/companies">{t.companies}</Link></section></div>;
}
