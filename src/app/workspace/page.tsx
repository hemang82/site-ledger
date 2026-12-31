import {getMessages} from "@/lib/i18n";
import {requireTenant,hasPermission} from "@/modules/auth/session";
export default async function Workspace(){
 const [t,ctx]=await Promise.all([getMessages(),requireTenant()]);
 return <section className="panel"><h2>{ctx.organization.name}</h2><p className="muted mt-2">{ctx.user.name}</p><p className="status mt-5">{hasPermission(ctx,"dashboard.view")?t.pending:t.no_access}</p></section>;
}
