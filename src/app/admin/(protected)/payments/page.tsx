import Link from "next/link";
import {requirePlatformAdmin} from "@/modules/platform/guard";
import {getMessages} from "@/lib/i18n";
import {SubscriptionPayment} from "@/modules/billing/models";
import {Organization} from "@/modules/auth/models";
import {pageNumber} from "@/modules/billing/read";
import {PaymentRecord,Pagination} from "@/components/billing-records";
import {PaymentReview} from "@/components/billing-forms";
export default async function Payments({searchParams}:{searchParams:Promise<{page?:string;status?:string}>}){
 const [,t,params]=await Promise.all([requirePlatformAdmin(),getMessages(),searchParams]);
 const page=pageNumber(params.page),size=20;
 const status=["pending","approved","rejected","all"].includes(params.status??"")?params.status as "pending"|"approved"|"rejected"|"all":"pending";
 const filter=status==="all"?{}:{status};
 const [payments,total]=await Promise.all([SubscriptionPayment.find(filter).sort({createdAt:-1,_id:-1}).skip((page-1)*size).limit(size).lean(),SubscriptionPayment.countDocuments(filter)]);
 const orgs=await Organization.find({_id:{$in:payments.map(p=>p.organizationId)}}).select("name status").lean();
 const names=new Map(orgs.map(o=>[String(o._id),o]));
 return <div className="grid gap-5"><div className="page-heading"><div><h1>{t.payments}</h1><p className="muted">{t.payment_description}</p></div></div><div className="panel flex flex-wrap gap-2">{["pending","approved","rejected","all"].map(s=><Link key={s} aria-current={status===s?"page":undefined} className={"button "+(status===s?"":"secondary")} href={"/admin/payments?status="+s}>{s==="pending"?t.pending_review:s==="approved"?t.payment_approved:s==="rejected"?t.payment_rejected:t.all_records}</Link>)}</div>
 {payments.length===0&&<p className="panel muted">{t.no_payments}</p>}{payments.map(p=><article className="panel grid gap-3" key={String(p._id)}><Link className="auth-link font-semibold break-words" href={"/admin/companies/"+p.organizationId}>{names.get(String(p.organizationId))?.name??"—"}</Link><PaymentRecord t={t} payment={p}/>{p.status==="pending"&&<details className="payment-review"><summary className="cursor-pointer font-semibold text-brand">{t.review_payment}</summary><div className="grid gap-3 mt-3">{names.get(String(p.organizationId))?.status==="suspended"&&<p className="status" data-tone="warning">{t.suspended_review_note}</p>}<PaymentReview t={t} id={String(p._id)}/></div></details>}</article>)}<Pagination t={t} base="/admin/payments" page={page} total={total} size={size} filters={{status}}/></div>;
}
