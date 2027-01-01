import Link from "next/link";
import {redirect} from "next/navigation";
import {requireTenant,hasPermission} from "@/modules/auth/session";
import {getMessages} from "@/lib/i18n";
import {canListLedger} from "@/modules/finance/access";
import {categoryOptions} from "@/modules/finance/read";
import {categoryChoices} from "@/modules/finance/labels";
import {CategoryForm,ActiveForm} from "@/components/finance-forms";
export default async function Categories(){
 const [ctx,t]=await Promise.all([requireTenant(),getMessages()]);
 if(!canListLedger(ctx)||!hasPermission(ctx,"ledger.post"))redirect("/no-access");
 const categories=await categoryOptions(ctx),organizationId=String(ctx.organization._id);
 return <div className="grid gap-5"><div className="page-heading"><h1>{t.finance_categories}</h1><Link href="/workspace/ledger" className="button secondary">{t.finance_ledger}</Link></div><section className="panel grid gap-3"><h2>{t.finance_add_category}</h2><CategoryForm t={t} organizationId={organizationId}/></section>
 <section className="grid gap-4 sm:grid-cols-2">{(["in","out"] as const).map(kind=><div className="panel grid gap-3" key={kind}><h2>{t[`finance_${kind}`]}</h2>{categoryChoices(t,[],kind).map(c=><span className="text-sm" key={c.id}>{c.name}</span>)}{categories.filter(c=>c.kind===kind).map(c=><article className="master-record" key={c.id}><div className="flex justify-between gap-3 flex-wrap"><strong>{c.name}</strong><span className="state-chip" data-tone={c.active?"success":"warning"}>{c.active?t.active:t.inactive}</span></div>{c.active&&<CategoryForm key={c.revision} t={t} organizationId={organizationId} category={c}/>}<ActiveForm t={t} organizationId={organizationId} id={c.id} revision={c.revision} active={c.active} kind="category"/></article>)}</div>)}</section></div>;
}
