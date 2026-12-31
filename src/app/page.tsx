import Link from "next/link";
import {Users,Wallet,ClipboardList} from "lucide-react";
import {Header} from "@/components/header";
import {getMessages} from "@/lib/i18n";
export default async function Home(){
  const t=await getMessages();
  return <><Header/><main className="shell"><section className="hero"><h1>{t.headline}</h1><p className="muted text-lg mt-5">{t.intro}</p><Link href="/register" className="button mt-8">{t.register}</Link><Link href="/preview" className="button secondary mt-8 ml-3">{t.preview}</Link></section><h2 className="mb-4">{t.roadmap}</h2><div className="grid gap-4 md:grid-cols-3">{[[Users,t.labor,t.laborDesc],[Wallet,t.ledger,t.ledgerDesc],[ClipboardList,t.billing,t.billingDesc]].map(([Icon,title,desc],i)=>{const Component=Icon as typeof Users;return <article className="panel" key={i}><Component className="mb-4 text-teal-700" size={28}/><h2>{String(title)}</h2><p className="muted mt-2">{String(desc)}</p></article>})}</div></main></>;
}
