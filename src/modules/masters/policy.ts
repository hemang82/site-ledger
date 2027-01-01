import {z} from "zod";
import {nameSchema,emailSchema,objectIdSchema} from "../auth/validation";
import {maxPaise} from "../billing/policy";

// India business identifiers: format and consistency checks, not government verification.
export const gstStates=[
 ["01","Jammu & Kashmir","જમ્મુ અને કાશ્મીર"],["02","Himachal Pradesh","હિમાચલ પ્રદેશ"],["03","Punjab","પંજાબ"],["04","Chandigarh","ચંડીગઢ"],["05","Uttarakhand","ઉત્તરાખંડ"],["06","Haryana","હરિયાણા"],["07","Delhi","દિલ્હી"],["08","Rajasthan","રાજસ્થાન"],["09","Uttar Pradesh","ઉત્તર પ્રદેશ"],["10","Bihar","બિહાર"],["11","Sikkim","સિક્કિમ"],["12","Arunachal Pradesh","અરુણાચલ પ્રદેશ"],["13","Nagaland","નાગાલેન્ડ"],["14","Manipur","મણિપુર"],["15","Mizoram","મિઝોરમ"],["16","Tripura","ત્રિપુરા"],["17","Meghalaya","મેઘાલય"],["18","Assam","આસામ"],["19","West Bengal","પશ્ચિમ બંગાળ"],["20","Jharkhand","ઝારખંડ"],["21","Odisha","ઓડિશા"],["22","Chhattisgarh","છત્તીસગઢ"],["23","Madhya Pradesh","મધ્ય પ્રદેશ"],["24","Gujarat","ગુજરાત"],["26","Dadra & Nagar Haveli and Daman & Diu","દાદરા અને નગર હવેલી તથા દમણ અને દીવ"],["27","Maharashtra","મહારાષ્ટ્ર"],["29","Karnataka","કર્ણાટક"],["30","Goa","ગોવા"],["31","Lakshadweep","લક્ષદ્વીપ"],["32","Kerala","કેરળ"],["33","Tamil Nadu","તમિલનાડુ"],["34","Puducherry","પુડુચેરી"],["35","Andaman & Nicobar Islands","આંદામાન અને નિકોબાર"],["36","Telangana","તેલંગાણા"],["37","Andhra Pradesh","આંધ્ર પ્રદેશ"],["38","Ladakh","લદાખ"],["97","Other territory","અન્ય પ્રદેશ"]
] as const;
const stateCodes=gstStates.map(s=>s[0]) as readonly string[];
export const stateCodeSchema=z.string().trim().refine(v=>stateCodes.includes(v),"state");
export function gstinChecksum(value:string){
 if(!/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[A-Z0-9]$/.test(value))return false;
 const alphabet="0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";let sum=0;
 for(let i=0;i<14;i++){const v=alphabet.indexOf(value[i])*(i%2===0?1:2);sum+=Math.floor(v/36)+v%36;}
 return alphabet[(36-sum%36)%36]===value[14];
}
export const cleanText=(max:number,min=0)=>z.string().trim().min(min).max(max).refine(v=>!/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/u.test(v),"control characters");
const optionalName=(max:number)=>z.union([z.literal(""),nameSchema(max)]).default("");
export const panSchema=z.string().trim().toUpperCase().refine(v=>v===""||/^[A-Z]{5}\d{4}[A-Z]$/.test(v),"PAN").default("");
export const gstinSchema=z.string().trim().toUpperCase().refine(v=>v===""||gstinChecksum(v),"GSTIN").default("");
export const pinSchema=z.string().trim().regex(/^[1-9]\d{5}$/);
export const phoneSchema=z.string().trim().refine(v=>v===""||/^[6-9]\d{9}$/.test(v),"phone").default("");
export const ifscSchema=z.string().trim().toUpperCase().regex(/^[A-Z]{4}0[A-Z0-9]{6}$/);
export const bankAccountSchema=z.string().trim().regex(/^\d{6,18}$/);
export const udyamSchema=z.string().trim().toUpperCase().refine(v=>v===""||/^UDYAM-[A-Z]{2}-\d{2}-\d{7}$/.test(v),"UDYAM").default("");
export const revisionInput=z.string().regex(/^\d{1,9}$/).transform(Number).pipe(z.number().int().min(0).max(999999999));
const optionalId=z.union([z.literal(""),objectIdSchema]);
const organizationId=objectIdSchema;
const taxIdentity={stateCode:stateCodeSchema,pan:panSchema,gstin:gstinSchema};
export function taxConsistent(d:{stateCode:string;pan:string;gstin:string}){
 return !d.gstin||(d.gstin.slice(0,2)===d.stateCode&&(!d.pan||d.gstin.slice(2,12)===d.pan));
}
export const profileFields=z.object({
 legalName:nameSchema(120),proprietor:optionalName(120),address:cleanText(500,3),city:nameSchema(100),district:nameSchema(100),pincode:pinSchema,...taxIdentity,
 udyam:udyamSchema,udyamCategory:z.enum(["","micro","small","medium"]).default(""),signatory:optionalName(120),
 gstDefault:z.enum(["none","18"]),
}).refine(taxConsistent,{path:["gstin"],message:"GSTIN state/PAN mismatch"}).refine(v=>!!v.udyam===!!v.udyamCategory,{path:["udyam"],message:"UDYAM number and category must be paired"});
export const profileInput=profileFields.and(z.object({organizationId,revision:revisionInput,bankAction:z.enum(["keep","replace","remove"]),
 bankName:cleanText(100).default(""),branch:cleanText(100).default(""),ifsc:z.string().trim().toUpperCase().default(""),accountNumber:z.string().trim().default("")}).refine(d=>d.bankAction!=="replace"||(nameSchema(100).safeParse(d.bankName).success&&nameSchema(100).safeParse(d.branch).success&&ifscSchema.safeParse(d.ifsc).success&&bankAccountSchema.safeParse(d.accountNumber).success),{path:["accountNumber"],message:"Complete valid bank information required"}));
export const clientFields=z.object({
 name:nameSchema(120),billingAddress:cleanText(500,3),...taxIdentity,
 contactPerson:optionalName(120),phone:phoneSchema,email:z.union([z.literal(""),emailSchema]).default(""),
}).refine(taxConsistent,{path:["gstin"],message:"GSTIN state/PAN mismatch"});
export const clientInput=clientFields.and(z.object({organizationId,recordId:optionalId,revision:revisionInput}));
export const siteStatuses=["active","completed","on_hold"] as const;
export const dateOnlySchema=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v=>{
 const date=new Date(v+"T00:00:00Z");return Number.isFinite(+date)&&date.toISOString().slice(0,10)===v&&v>="1900-01-01"&&v<="2100-12-31";
},"calendar date");
export const contractInput=z.union([z.literal("").transform(()=>null),z.string().trim().regex(/^\d{1,12}(?:\.\d{1,2})?$/).transform(v=>{
 const [whole,fraction=""]=v.split(".");return Number(whole)*100+Number(fraction.padEnd(2,"0"));
}).pipe(z.number().int().min(0).max(maxPaise))]);
export const siteFields=z.object({
 name:nameSchema(120),location:cleanText(500,3),clientId:optionalId,startDate:dateOnlySchema,
 contractValue:contractInput,status:z.enum(siteStatuses),gstApplicable:z.enum(["true","false"]).transform(v=>v==="true"),
});
export const siteInput=siteFields.and(z.object({organizationId,recordId:optionalId,revision:revisionInput}));
export const archiveInput=z.object({organizationId,recordId:objectIdSchema,revision:revisionInput,archived:z.enum(["true","false"]).transform(v=>v==="true")});
export const nameKey=(name:string)=>name.normalize("NFKC").trim().replace(/\s+/gu," ").toLowerCase();
export function safeSearch(value:unknown){
 return typeof value==="string"?value.trim().slice(0,120):"";
}
export function searchPattern(value:string){return value.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");}
export function dateLabel(value:string){
 return new Intl.DateTimeFormat("en-IN",{timeZone:"UTC",day:"2-digit",month:"short",year:"numeric"}).format(new Date(value+"T00:00:00Z"));
}
export function siteCreateAllowed(plan:{features:string[];siteLimit:number}|null,existing:number){
 return !plan?null:!plan.features.includes("sites")?"site_feature_unavailable":existing>=plan.siteLimit?"site_limit_reached":null;
}
export function memberActivationAllowed(plan:{userLimit:number}|null,active:number){
 return !plan||active<plan.userLimit;
}
