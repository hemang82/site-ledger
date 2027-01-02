import {z} from "zod";
import {nameSchema,objectIdSchema} from "../auth/validation";
import {dateOnlySchema,cleanText,revisionInput,ifscSchema} from "../masters/policy";
import {maxPaise,paiseSchema} from "../billing/policy";
export const accountTypes=["bank","cash","upi"] as const;
export const entryKinds=["in","out","transfer"] as const;
export const paymentTypes=["upad","paghar","bonus"] as const;
export const workerPaymentModes=["cash","upi","bank_transfer","cheque"] as const;
export const incomeCategories=["client_payment","ra_receipt","personal_deposit","refund_loan","other_income"] as const;
export const expenseCategories=["material","labor","tea_snacks","transport_fuel","equipment","contractor","other_expense"] as const;
export const categoryCodes=[...incomeCategories,...expenseCategories,"custom",""] as const;
export type EntryKind=typeof entryKinds[number];
export type EntrySource="manual"|"worker";
export type PaymentType=typeof paymentTypes[number];
export type PaymentMode=typeof workerPaymentModes[number];
export type AccountType=typeof accountTypes[number];
export const allowNegativeBalance=false; // Conservative until client confirms overdraft policy.
const id=objectIdSchema.transform(v=>v.toLowerCase());
const optionalId=z.union([z.literal(""),id]);
const openingAmount=z.string().trim().regex(/^-?\d{1,12}(?:\.\d{1,2})?$/).transform(v=>{
 const [whole,fraction=""]=v.replace(/^-/,"").split(".");
 return (Number(whole)*100+Number(fraction.padEnd(2,"0")))*(v.startsWith("-")?-1:1);
}).pipe(z.number().int().min(allowNegativeBalance?-maxPaise:0).max(maxPaise)).transform(v=>v===0?0:v);
const identity={organizationId:id,recordId:optionalId,revision:revisionInput};
export const accountInput=z.object({...identity,name:nameSchema(120),type:z.enum(accountTypes),last4:z.string().trim().regex(/^(?:\d{4})?$/),ifsc:z.union([z.literal(""),ifscSchema]),openingBalance:openingAmount,openingDate:dateOnlySchema,siteId:z.literal("").default("")}).refine(v=>v.type==="bank"||(!v.last4&&!v.ifsc),"Bank fields only for bank account");
export const activeInput=z.object({organizationId:id,recordId:id,revision:revisionInput,active:z.enum(["true","false"]).transform(v=>v==="true")});
export const categoryInput=z.object({...identity,name:nameSchema(80),kind:z.enum(["in","out"])});
export const entryInput=z.object({...identity,creationKey:z.uuidv4().transform(v=>v.toLowerCase()),source:z.enum(["manual","worker"]),kind:z.enum(entryKinds),date:dateOnlySchema,amount:paiseSchema,
 accountId:id,toAccountId:optionalId,siteId:optionalId,category:z.union([z.enum(categoryCodes),id]),title:cleanText(120).default(""),party:cleanText(120).default(""),reference:cleanText(100).default(""),note:cleanText(500).default(""),
 workerId:optionalId,paymentType:z.union([z.literal(""),z.enum(paymentTypes)]),mode:z.union([z.literal(""),z.enum(workerPaymentModes)]),
}).superRefine((v,ctx)=>{
 const invalid=(path:string)=>ctx.addIssue({code:"custom",path:[path],message:"Invalid entry relation"});
 if(v.kind==="transfer"){
  if(!v.toAccountId||v.accountId===v.toAccountId)invalid("toAccountId");
  if(v.category)invalid("category");
 }else{
  if(v.toAccountId)invalid("toAccountId");
  const standard=v.kind==="in"?incomeCategories:expenseCategories;
  if(!standard.some(c=>c===v.category)&&!objectIdSchema.safeParse(v.category).success)invalid("category");
 }
 if(v.source==="worker"){
  if(v.kind!=="out"||v.category!=="labor"||!v.workerId||!v.siteId||!v.paymentType||!v.mode||v.party)invalid("workerId");
 }else if(v.workerId||v.paymentType||v.mode)invalid("workerId");
});
// The simplified bank statement accepts only a manual credit/debit (or a safe correction).
export const bankEntryInput=z.object({...identity,creationKey:z.uuidv4().transform(v=>v.toLowerCase()),kind:z.enum(["in","out"]),date:dateOnlySchema,amount:paiseSchema,accountId:id,title:nameSchema(120),note:cleanText(500).default("")});
export function bankDirection(entry:{kind:EntryKind;accountId:string;toAccountId:string},accountId:string):"in"|"out"|null{
 if(entry.kind==="transfer")return entry.toAccountId===accountId?"in":entry.accountId===accountId?"out":null;
 return entry.accountId===accountId?entry.kind:null;
}
export type FinancialEntryInput=z.infer<typeof entryInput>;
export function accountPaymentMode(type:AccountType):PaymentMode{return type==="bank"?"bank_transfer":type;}
export const voidInput=z.object({organizationId:id,recordId:id,revision:revisionInput,reason:cleanText(300,3)});
export function ledgerFeatureAllowed(plan:{features:string[]}|null){return !plan||plan.features.includes("ledger");}
export function payrollFeatureAllowed(plan:{features:string[]}|null){return !plan||plan.features.includes("workers");}
export function categoryAllowed(kind:EntryKind,code:string,custom:boolean){
 return kind==="transfer"?code===""&&!custom:code==="custom"?custom:!custom&&(kind==="in"?incomeCategories:expenseCategories).some(v=>v===code);
}
export type Movement={kind:EntryKind;accountId:string;toAccountId?:string|null;amountPaise:number};
export function movementLegs(entry:Movement){
 return [{accountId:entry.accountId,signedPaise:entry.kind==="in"?entry.amountPaise:-entry.amountPaise},...(entry.kind==="transfer"&&entry.toAccountId?[{accountId:entry.toAccountId,signedPaise:entry.amountPaise}]:[])];
}
export function payrollBalance(initial:bigint,earnedBefore:bigint,paidBefore:bigint,earned:bigint,paid:bigint){
 const carried=initial+earnedBefore-paidBefore;return {carried,earned,paid,payable:carried+earned-paid};
}

export const settlementInput=z.object({organizationId:id,workerId:id,date:dateOnlySchema,creationKey:z.uuidv4().transform(v=>v.toLowerCase()),amount:paiseSchema,expectedDue:z.string().regex(/^\d{1,32}$/),note:cleanText(500).default("")});
