import {getMessages,getLocale} from "@/lib/i18n";
import {WorkspaceShell} from "@/components/workspace-shell";
import {WorkspaceOverview} from "@/components/workspace-overview";
export default async function Preview(){
 const [t,lang]=await Promise.all([getMessages(),getLocale()]);
 return <WorkspaceShell t={t} lang={lang} company="Demo Construction" user="Demo Owner" email="owner@example.com" owner preview><WorkspaceOverview t={t} company="Demo Construction" user="Demo Owner" email="owner@example.com" status="pending" owner preview/></WorkspaceShell>;
}
