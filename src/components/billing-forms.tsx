"use client";
import {useActionState,useState} from "react";
import {savePlan,togglePlan,startTrial,submitOwnerPayment,submitAdminPayment,reviewPayment} from "@/modules/billing/actions";
import {updateCompany} from "@/modules/platform/company-actions";
import {money,planFeatures,type Cycle} from "@/modules/billing/policy";
import {statusTone} from "@/lib/status-tone";
import type en from "@/messages/en.json";
type T=typeof en;
export type PlanCard={id:string;name:string;version:number;monthly:number;yearly:number;trialDays:number;siteLimit:number;userLimit:number;features:string[];active?:boolean};
function Feedback({state,t}:{state:string;t:T}){return state?<p className="status" data-tone={statusTone(state)} role="status">{t[state as keyof T]??t.unavailable}</p>:null;}
function Submit({pending,t,label}:{pending:boolean;t:T;label:string}){return <button className="button justify-self-start" disabled={pending}>{pending?t.pending_action:label}</button>;}
export function CompanyEditForm({t,company}:{t:T;company:{id:string;name:string;status:string}}){
 const [state,submit,pending]=useActionState(updateCompany,"");
 return <form action={submit} className="grid gap-4"><input type="hidden" name="organizationId" value={company.id}/><input type="hidden" name="previousName" value={company.name}/><input type="hidden" name="previousStatus" value={company.status}/>
 <div className="grid gap-4 sm:grid-cols-2"><label>{t.company}<input name="name" defaultValue={company.name} maxLength={120} minLength={2} required/></label><label>{t.company_status}<select name="status" defaultValue={company.status}><option value="pending">{t.pending_status}</option><option value="active">{t.active}</option><option value="suspended">{t.suspended}</option></select></label></div>
 <p className="muted text-sm">{t.company_status_note}</p><label>{t.change_reason}<input name="reason" minLength={3} maxLength={300} required/></label>
 <Submit pending={pending} t={t} label={t.save}/><Feedback state={state} t={t}/></form>;
}
export function PlanForm({t,plan}:{t:T;plan?:PlanCard}){
 const [state,submit,pending]=useActionState(savePlan,"");
 return <form action={submit} className="grid gap-4"><input type="hidden" name="planId" value={plan?.id??""}/><input type="hidden" name="version" value={plan?.version??""}/>
 <label>{t.plan_name}<input name="name" required minLength={2} maxLength={80} defaultValue={plan?.name}/></label>
 <div className="grid gap-3 sm:grid-cols-2"><label>{t.monthly_price}<input name="monthly" type="number" min=".01" max="999999999999.99" step=".01" required defaultValue={plan?plan.monthly/100:undefined}/></label><label>{t.yearly_price}<input name="yearly" type="number" min=".01" max="999999999999.99" step=".01" required defaultValue={plan?plan.yearly/100:undefined}/></label><label>{t.trial_days}<input name="trialDays" type="number" min="0" max="90" step="1" required defaultValue={plan?.trialDays??0}/></label><label>{t.site_limit}<input name="siteLimit" type="number" min="1" max="100000" step="1" required defaultValue={plan?.siteLimit??1}/></label><label>{t.user_limit}<input name="userLimit" type="number" min="1" max="100000" step="1" required defaultValue={plan?.userLimit??1}/></label></div>
 <fieldset className="permission-group"><legend>{t.plan_features}</legend><div className="permission-grid">{planFeatures.map(feature=><label className="permission-option" key={feature}><input type="checkbox" name="features" value={feature} defaultChecked={plan?.features.includes(feature)??false}/>{t[("feature_"+feature) as keyof T]}</label>)}</div></fieldset>
 <Submit pending={pending} t={t} label={plan?t.save:t.create_plan}/><Feedback state={state} t={t}/></form>;
}
export function PlanAvailability({t,plan}:{t:T;plan:PlanCard}){
 const [state,submit,pending]=useActionState(togglePlan,"");
 return <form action={submit} className="grid gap-2"><input type="hidden" name="planId" value={plan.id}/><input type="hidden" name="version" value={plan.version}/><input type="hidden" name="active" value={String(!plan.active)}/><button className="button secondary" disabled={pending}>{plan.active?t.archive_plan:t.restore_plan}</button><Feedback state={state} t={t}/></form>;
}
export function TrialForm({t,organizationId,plans}:{t:T;organizationId:string;plans:PlanCard[]}){
 const options=plans.filter(p=>p.trialDays>0);
 const [selected,setSelected]=useState(options[0]?.id??"");
 const plan=options.find(p=>p.id===selected)??options[0];
 const [state,submit,pending]=useActionState(startTrial,"");
 if(!plan)return <p className="muted">{t.no_trial_plans}</p>;
 return <form action={submit} className="grid gap-3"><input type="hidden" name="organizationId" value={organizationId}/><input type="hidden" name="version" value={plan.version}/><label>{t.plan}<select name="planId" value={plan.id} onChange={e=>setSelected(e.target.value)}>{options.map(p=><option key={p.id} value={p.id}>{p.name} · {p.trialDays} {t.days}</option>)}</select></label><Submit pending={pending} t={t} label={t.start_trial}/><Feedback state={state} t={t}/></form>;
}
export function PaymentForm({t,organizationId,plans,today,admin=false}:{t:T;organizationId:string;plans:PlanCard[];today:string;admin?:boolean}){
 const [selected,setSelected]=useState(plans[0]?.id??"");
 const [cycle,setCycle]=useState<Cycle>("monthly");
 const [state,submit,pending]=useActionState(admin?submitAdminPayment:submitOwnerPayment,"");
 const plan=plans.find(p=>p.id===selected)??plans[0];
 if(!plan)return <p className="muted">{t.no_plans}</p>;
 return <form className="grid gap-4" action={submit}>
 <input type="hidden" name="organizationId" value={organizationId}/><input type="hidden" name="version" value={plan.version}/>
 <div className="grid sm:grid-cols-2 gap-4"><label>{t.plan}<select name="planId" value={plan.id} onChange={e=>setSelected(e.target.value)}>{plans.map(p=><option value={p.id} key={p.id}>{p.name}</option>)}</select></label><label>{t.billing_cycle}<select name="cycle" value={cycle} onChange={e=>setCycle(e.target.value as Cycle)}><option value="monthly">{t.monthly}</option><option value="yearly">{t.yearly}</option></select></label></div>
 <div className="billing-price"><span>{t.payable_amount}</span><strong>{money(plan[cycle])}</strong><span className="muted text-sm">{t.site_limit}: {plan.siteLimit} · {t.user_limit}: {plan.userLimit}</span></div>
 <div className="grid sm:grid-cols-2 gap-4"><label>{t.amount_paid}<input key={plan.id+cycle+plan.version} name="amount" type="number" min=".01" max="999999999999.99" step=".01" required defaultValue={plan[cycle]/100}/></label><label>{t.payment_method}<select name="method"><option value="upi">UPI</option><option value="bank_transfer">{t.bank_transfer}</option><option value="cash">{t.cash}</option><option value="cheque">{t.cheque}</option></select></label><label>{t.payment_reference}<input name="reference" minLength={3} maxLength={100} required/></label><label>{t.payment_date}<input type="date" name="paidDate" required max={today} defaultValue={today}/></label></div>
 <label>{t.payment_note}<input name="note" maxLength={300}/></label><p className="muted text-sm">{t.manual_payment_note}</p>
 <Submit pending={pending} t={t} label={t.record_payment}/><Feedback state={state} t={t}/></form>;
}
export function PaymentReview({t,id}:{t:T;id:string}){
 const [state,submit,pending]=useActionState(reviewPayment,"");
 return <form className="grid gap-3" action={submit}><input type="hidden" name="paymentId" value={id}/><label>{t.review_note}<input name="note" minLength={3} maxLength={300} required/></label><label>{t.review_decision}<select name="decision" required defaultValue=""><option value="" disabled>{t.select_decision}</option><option value="approved">{t.approve_payment}</option><option value="rejected">{t.reject_payment}</option></select></label><Submit pending={pending} t={t} label={t.save_review}/><Feedback state={state} t={t}/></form>;
}
