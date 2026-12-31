import {requireTenant} from "@/modules/auth/session";
import {Role} from "@/modules/auth/models";
import {getMessages} from "@/lib/i18n";
import {RoleForm} from "@/components/role-form";
export default async function Roles(){
 const [ctx,t]=await Promise.all([requireTenant(),getMessages()]);
 if(!ctx.owner)return <p>{t.no_access}</p>;
 const roles=await Role.find({organizationId:ctx.organization._id}).sort({name:1}).lean();
 return <div className="grid gap-5"><section className="panel"><h2 className="mb-4">{t.roles}</h2><RoleForm t={t}/></section><section className="panel">{roles.map(r=><article className="border-b border-slate-200 py-3" key={String(r._id)}><h3 className="font-bold">{r.name}</h3><p className="muted text-sm break-words">{r.permissions.join(" · ")}</p></article>)}</section></div>;
}
