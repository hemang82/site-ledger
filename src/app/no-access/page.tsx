import {getMessages} from "@/lib/i18n";
import {logout} from "@/modules/auth/actions";
export default async function NoAccess(){const t=await getMessages();return <main className="shell"><p>{t.no_access}</p><form action={logout}><button className="button mt-4">{t.logout}</button></form></main>;}
