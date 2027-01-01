import "server-only";
import {SubscriptionPlan} from "./models";
export async function availablePlans(){
 const plans=await SubscriptionPlan.find({active:true}).sort({name:1}).lean();
 return plans.map(p=>({id:String(p._id),name:p.name,version:p.version,monthly:p.monthly,yearly:p.yearly,trialDays:p.trialDays,siteLimit:p.siteLimit,userLimit:p.userLimit,features:p.features}));
}
export function pageNumber(raw:unknown){return typeof raw==="string"&&/^\d{1,5}$/.test(raw)?Math.max(1,Math.min(Number(raw),10000)):1;}
export function indiaToday(now=new Date()){return new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(now);}
