// SaaS subscription billing is separate from the construction Khatabook.
import {z} from "zod";
import {nameSchema,objectIdSchema} from "../auth/validation";

export const planFeatures=["sites","workers","attendance","ledger","billing","reports"] as const;
export const cycles=["monthly","yearly"] as const;
export const paymentMethods=["cash","upi","bank_transfer","cheque"] as const;
export const maxPaise=99_999_999_999_999;
export const paiseSchema=z.string().trim().regex(/^\d{1,12}(?:\.\d{1,2})?$/).transform(value=>{
 const [whole,fraction=""]=value.split(".");
 return Number(whole)*100+Number(fraction.padEnd(2,"0"));
}).pipe(z.number().int().positive().max(maxPaise));
const integer=(min:number,max:number)=>z.string().regex(/^\d{1,7}$/).transform(Number).pipe(z.number().int().min(min).max(max));
export const planInput=z.object({
 name:nameSchema(80),monthly:paiseSchema,yearly:paiseSchema,trialDays:integer(0,90),
 siteLimit:integer(1,100000),userLimit:integer(1,100000),
 features:z.array(z.enum(planFeatures)).min(1).max(planFeatures.length).refine(v=>new Set(v).size===v.length),
});
export const noteSchema=z.string().trim().max(300).refine(v=>! /\p{Cc}/u.test(v));
export const paymentInput=z.object({
 organizationId:objectIdSchema,planId:objectIdSchema,version:integer(1,9999999),
 cycle:z.enum(cycles),amount:paiseSchema,method:z.enum(paymentMethods),
 reference:z.string().trim().min(3).max(100).regex(/^[A-Za-z0-9][A-Za-z0-9./_-]*$/).transform(v=>v.toUpperCase()),
 paidDate:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),note:noteSchema,
});
export type PlanInput=z.infer<typeof planInput>;
export type PaymentInput=z.infer<typeof paymentInput>;
export type Cycle=typeof cycles[number];
export function parsePaidDate(value:string,now=new Date()):Date|null{
 // Date-only India business date. Date parsing must reject rollover (e.g. Feb 30).
 const instant=new Date(value+"T00:00:00+05:30");
 if(!Number.isFinite(+instant))return null;
 const formatted=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(instant);
 return formatted===value&&instant<=now?instant:null;
}
export function periodEnd(start:Date,cycle:Cycle):Date{
 // Calendar months, in IST, with last-day clamp (Jan 31 -> Feb 28/29).
 const shifted=new Date(+start+19800000);
 const day=shifted.getUTCDate();
 shifted.setUTCDate(1);
 shifted.setUTCMonth(shifted.getUTCMonth()+(cycle==="monthly"?1:12));
 const last=new Date(Date.UTC(shifted.getUTCFullYear(),shifted.getUTCMonth()+1,0)).getUTCDate();
 shifted.setUTCDate(Math.min(day,last));
 return new Date(+shifted-19800000);
}
export function periodState(period:{startsAt:Date;endsAt:Date;kind:string},now=new Date()){
 return period.startsAt>now?"scheduled":period.endsAt<=now?"expired":period.kind==="trial"?"trial":"paid_active";
}
export function money(paise:number){
 return new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",minimumFractionDigits:2}).format(paise/100);
}
export function billingDate(date:Date){
 return new Intl.DateTimeFormat("en-IN",{timeZone:"Asia/Kolkata",day:"2-digit",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit"}).format(date);
}
