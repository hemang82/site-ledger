import Link from "next/link";
import {emailAuthEnabled} from "@/modules/auth/email-policy";
import {requireTenant,hasPermission} from "@/modules/auth/session";
import {Membership,User,Role,Invitation} from "@/modules/auth/models";
import {Site} from "@/modules/masters/models";
import {getMessages} from "@/lib/i18n";
import {InviteForm,MemberForm,RevokeForm} from "@/components/team-forms";
export default async function Team(){
 const [ctx,t]=await Promise.all([requireTenant(),getMessages()]);
 if(!hasPermission(ctx,"team.view"))return <p>{t.no_access}</p>;
 const emailEnabled=emailAuthEnabled();
 const org=ctx.organization._id,orgId=String(org);
 const [members,roles,invites]=await Promise.all([Membership.find({organizationId:org}).sort({createdAt:1}).lean(),Role.find({organizationId:org,active:true}).sort({name:1}).lean(),ctx.owner?Invitation.find({organizationId:org,expiresAt:{$gt:new Date()}}).sort({createdAt:-1}).lean():Promise.resolve([])]);
 const users=await User.find({_id:{$in:members.map(m=>m.userId)}}).select("name email").lean();
 const roleOptions=roles.map(r=>({id:String(r._id),name:r.name}));
 const sites=ctx.owner?(await Site.find({organizationId:org}).select("name archived").sort({name:1}).lean()).map(s=>({id:String(s._id),name:s.name,archived:s.archived})):[];
 return <div className="grid gap-5"><div className="page-heading"><div><h1>{t.team}</h1><p className="muted">{t.team_desc}</p></div></div>
 {ctx.owner&&<section className="panel"><h2 className="mb-4">{t.invite}</h2>{!emailEnabled?<p className="muted">{t.invites_paused}</p>:roleOptions.length?<InviteForm roles={roleOptions} orgId={orgId} t={t}/>:<Link className="auth-link" href="/workspace/roles">{t.no_roles}</Link>}</section>}
 <section className="panel"><h2 className="mb-3">{t.members} · {members.length}</h2>{members.map(m=>{const user=users.find(u=>String(u._id)===String(m.userId));const isOwner=String(m.userId)===String(ctx.organization.ownerId);if(!user)return null;return <details className="role-row" key={String(m._id)}><summary><span className="avatar">{user.name[0]}</span><span className="flex-1 min-w-0"><strong className="block truncate">{user.name}</strong><small className="muted break-all">{user.email}</small></span><span className="state-chip">{isOwner?t.owner:roleOptions.find(r=>r.id===String(m.roleId))?.name??t.member}</span><span className="muted text-xs">{m.status==="active"?t.active:t.inactive}</span></summary>{isOwner?<p className="muted pt-3">{t.owner_protected}</p>:ctx.owner?<MemberForm roles={roleOptions} orgId={orgId} t={t} key={m.updatedAt.toISOString()} sites={sites} member={{id:String(m._id),roleId:String(m.roleId??""),status:m.status,siteAccess:m.siteAccess,assignedSiteIds:m.assignedSiteIds.map(String)}}/>:null}</details>})}</section>
 {ctx.owner&&<section className="panel"><h2 className="mb-3">{t.pending_invites}</h2>{invites.length?invites.map(i=><div className="invite-row" key={String(i._id)}><div className="min-w-0"><strong className="break-all">{i.email}</strong><p className="muted text-sm">{roleOptions.find(r=>r.id===String(i.roleId))?.name??t.role}</p></div><RevokeForm orgId={orgId} t={t} id={String(i._id)}/></div>):<p className="muted">{t.no_invites}</p>}</section>}</div>;
}
