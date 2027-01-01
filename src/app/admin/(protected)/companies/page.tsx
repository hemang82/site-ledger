import {emailAuthEnabled} from "@/modules/auth/email-policy";
import {requirePlatformAdmin} from "@/modules/platform/guard";
import {getMessages} from "@/lib/i18n";
import {Organization,User} from "@/modules/auth/models";
import {OwnerInvite} from "@/modules/platform/models";
import {CompanyInviteForm,OwnerRevokeForm} from "@/components/admin-forms";
export default async function Companies(){
 const [,t]=await Promise.all([requirePlatformAdmin(),getMessages()]);
 const [orgs,invites]=await Promise.all([Organization.find().sort({createdAt:-1}).limit(100).lean(),OwnerInvite.find({expiresAt:{$gt:new Date()}}).sort({createdAt:-1}).limit(100).lean()]);
 const owners=await User.find({_id:{$in:orgs.map(o=>o.ownerId)}}).select("email name").lean();
 return <div className="grid gap-5"><div className="page-heading"><div><h1>{t.companies}</h1><p className="muted">{t.company_onboarding_desc}</p></div></div><section className="panel"><h2 className="mb-4">{t.invite_owner}</h2>{emailAuthEnabled()?<CompanyInviteForm t={t}/>:<p className="muted">{t.invites_paused}</p>}</section><section className="panel"><h2 className="mb-3">{t.pending_invites}</h2>{invites.length?invites.map(i=><div className="invite-row" key={String(i._id)}><div className="min-w-0"><strong className="break-all">{i.company}</strong><p className="muted text-sm break-all">{i.email}</p></div><OwnerRevokeForm t={t} id={String(i._id)}/></div>):<p className="muted">{t.no_invites}</p>}</section><section className="panel"><h2 className="mb-3">{t.companies}</h2><p className="muted text-sm">{t.recent_100}</p>{orgs.length?orgs.map(o=><div className="invite-row" key={String(o._id)}><div className="min-w-0"><strong className="break-words">{o.name}</strong><p className="muted text-sm break-all">{owners.find(u=>String(u._id)===String(o.ownerId))?.email??"—"}</p></div><span className="state-chip self-start" data-tone={o.status==="active"?"success":o.status==="suspended"?"danger":"warning"}>{o.status==="active"?t.active_status:o.status==="suspended"?t.suspended:t.pending_status}</span></div>):<p className="muted">{t.no_companies}</p>}</section></div>;
}
