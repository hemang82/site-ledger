import Link from "next/link";
import {Building2,ShieldCheck,Users,ArrowUpRight,CheckCircle2} from "lucide-react";
import type en from "@/messages/en.json";
export function WorkspaceOverview({t,company,user,email,status,owner,preview=false}:{t:typeof en;company:string;user:string;email:string;status:string;owner:boolean;preview?:boolean}){
 return <div className="grid gap-6">
  {preview&&<p className="status">{t.preview_note}</p>}
  <div className="page-heading"><div><h1>{t.welcome}, {user}</h1><p className="muted">{t.workspace_desc}</p></div></div>
  <section className="workspace-banner"><div className="flex items-center gap-3"><span className="company-icon"><Building2 size={26}/></span><div><h2>{company}</h2><p>{t.organization_desc}</p></div></div><span className="state-chip" data-tone={status==="active"?"success":"warning"}>{status==="active"?t.active_status:t.pending_status}</span></section>
  <div className="grid gap-4 md:grid-cols-2"><section className="panel"><div className="flex gap-3 items-center"><span className="metric-icon"><ShieldCheck size={22}/></span><div><h2>{t.account}</h2><p className="muted text-sm">{t.account_desc}</p></div></div><div className="mt-5 flex items-center gap-2 break-all"><CheckCircle2 size={18} className="text-positive shrink-0"/>{email}</div><p className="muted text-sm mt-2">{owner?t.owner:t.member}</p></section><section className="panel"><div className="flex gap-3 items-center"><span className="metric-icon"><Building2 size={22}/></span><div><h2>{t.company_setup}</h2><p className="muted text-sm">{t.company_status}</p></div></div><p className="status mt-5" data-tone={status==="pending"?"warning":"success"}>{status==="pending"?t.pending:t.active_status}</p></section></div>
  {owner&&<section><h2 className="mb-3">{t.access_setup}</h2><div className="grid md:grid-cols-2 gap-4">{[{Icon:Users,title:t.team,desc:t.team_desc,href:"/workspace/team"},{Icon:ShieldCheck,title:t.roles,desc:t.roles_desc,href:"/workspace/roles"}].map(({Icon,title,desc,href})=><article key={href} className="panel"><Icon className="text-brand mb-3" size={24}/><h2>{title}</h2><p className="muted text-sm mt-2">{desc}</p>{!preview&&<Link href={href} className="auth-link inline-flex items-center gap-1 mt-4">{t.access_setup}<ArrowUpRight size={15}/></Link>}</article>)}</div></section>}
 </div>;
}
