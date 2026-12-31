import {requireTenant} from "@/modules/auth/session";
import {Role} from "@/modules/auth/models";
import {getMessages} from "@/lib/i18n";
import {RoleForm} from "@/components/role-form";
import {ShieldCheck} from "lucide-react";
export default async function Roles(){
 const [ctx,t]=await Promise.all([requireTenant(),getMessages()]);
 if(!ctx.owner)return <p>{t.no_access}</p>;
 const roles=await Role.find({organizationId:ctx.organization._id,active:true}).sort({name:1}).lean();
 const orgId=String(ctx.organization._id);
 return <div className="grid gap-5"><div className="page-heading"><div><h1>{t.roles}</h1><p className="muted">{t.roles_desc}</p></div></div>
 <section className="panel"><h2 className="mb-4">{t.role_count} · {roles.length}</h2>{roles.length===0?<p className="muted">{t.no_roles_yet}</p>:roles.map(r=><details className="role-row" key={String(r._id)}><summary><span className="metric-icon"><ShieldCheck size={20}/></span><span className="flex-1"><strong className="block">{r.name}</strong><small className="muted">{r.permissions.length} {t.permissions}</small></span><span className="auth-link">{t.edit_role}</span></summary><div className="pt-4"><RoleForm t={t} orgId={orgId} role={{id:String(r._id),name:r.name,permissions:r.permissions}}/></div></details>)}</section>
 <details className="panel" open={roles.length===0}><summary className="font-semibold text-lg cursor-pointer">{t.new_role}</summary><div className="pt-5"><RoleForm t={t} orgId={orgId}/></div></details></div>;
}
