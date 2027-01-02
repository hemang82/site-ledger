import "server-only";
import {Schema,model,models,type Model,type InferSchemaType} from "mongoose";
import {ensureModelIndexes} from "../../lib/model-indexes";
import {nameSchema} from "../auth/validation";
import {cleanText,dateOnlySchema,ifscSchema,nameKey} from "../masters/policy";
import {maxPaise} from "../billing/policy";
import {accountTypes,categoryCodes,categoryAllowed,entryKinds,paymentTypes,workerPaymentModes,allowNegativeBalance} from "./policy";
const oid=Schema.Types.ObjectId;
const org={type:oid,ref:"Organization",required:true,immutable:true};
const actor={type:oid,ref:"User",required:true};
const revision={type:Number,required:true,min:1,max:999999999,default:1,validate:Number.isSafeInteger};
const base={organizationId:org,revision,createdBy:{...actor,immutable:true},updatedBy:actor};
const named=(max:number)=>({type:String,required:true,trim:true,validate:(v:string)=>nameSchema(max).safeParse(v).success});
const txt=(max:number)=>({type:String,default:"",validate:(v:string)=>cleanText(max).safeParse(v).success});
const date={type:String,required:true,validate:(v:string)=>dateOnlySchema.safeParse(v).success};
const amount={type:Number,required:true,min:1,max:maxPaise,validate:Number.isSafeInteger};
const status={type:String,enum:["posted","void"] as const,required:true,default:"posted"};
const accountSchema=new Schema({...base,name:named(120),nameKey:{type:String,required:true},type:{type:String,enum:accountTypes,required:true},
 last4:{type:String,default:"",match:/^(?:\d{4})?$/},ifsc:{type:String,default:"",validate:(v:string)=>!v||ifscSchema.safeParse(v).success},
 openingBalancePaise:{type:Number,required:true,min:allowNegativeBalance?-maxPaise:0,max:maxPaise,validate:Number.isSafeInteger},openingDate:date,
 siteId:{type:oid,ref:"Site",default:null},active:{type:Boolean,required:true,default:true},
},{timestamps:true});
accountSchema.index({organizationId:1,nameKey:1},{unique:true});
accountSchema.index({organizationId:1,siteId:1,active:1,name:1});
accountSchema.pre("validate",function(){if(this.nameKey!==nameKey(this.name)||this.type!=="bank"&&(this.last4||this.ifsc))this.invalidate("name","Invalid account");});
const categorySchema=new Schema({...base,name:named(80),nameKey:{type:String,required:true},kind:{type:String,enum:["in","out"] as const,required:true,immutable:true},active:{type:Boolean,required:true,default:true}},{timestamps:true});
categorySchema.index({organizationId:1,kind:1,nameKey:1},{unique:true});
categorySchema.index({organizationId:1,kind:1,active:1,name:1});
categorySchema.pre("validate",function(){if(this.nameKey!==nameKey(this.name))this.invalidate("nameKey","Invalid category");});
const entrySchema=new Schema({...base,creationKey:{type:String,required:true,immutable:true,match:/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/},
 source:{type:String,enum:["manual","worker"] as const,required:true,immutable:true},kind:{type:String,enum:entryKinds,required:true},date,amountPaise:amount,
 accountId:{type:oid,ref:"FinanceAccount",required:true},toAccountId:{type:oid,ref:"FinanceAccount",default:null},siteId:{type:oid,ref:"Site",default:null},
 categoryCode:{type:String,enum:categoryCodes,default:""},customCategoryId:{type:oid,ref:"FinanceCategory",default:null},
 title:txt(120),party:txt(120),reference:txt(100),note:txt(500),status,voidReason:txt(300),workerPaymentId:{type:oid,ref:"WorkerPayment",default:null},
},{timestamps:true});
entrySchema.index({organizationId:1,creationKey:1},{unique:true});
entrySchema.index({organizationId:1,workerPaymentId:1},{unique:true,partialFilterExpression:{workerPaymentId:{$type:"objectId"}}});
entrySchema.index({organizationId:1,accountId:1,date:1,createdAt:1,_id:1});
entrySchema.index({organizationId:1,toAccountId:1,date:1,createdAt:1,_id:1});
entrySchema.index({organizationId:1,siteId:1,date:-1});
entrySchema.index({organizationId:1,date:-1,createdAt:-1,_id:-1});
entrySchema.pre("validate",function(){
 const transfer=this.kind==="transfer";
 if(transfer!==!!this.toAccountId||this.toAccountId&&String(this.toAccountId)===String(this.accountId)||!categoryAllowed(this.kind,this.categoryCode??"",!!this.customCategoryId))this.invalidate("kind","Invalid transaction legs or category");
 if((this.source==="worker")!==!!this.workerPaymentId||this.source==="worker"&&(this.kind!=="out"||this.categoryCode!=="labor"||!this.siteId))this.invalidate("workerPaymentId","Invalid worker payment link");
 if(this.status==="void"&&!cleanText(300,3).safeParse(this.voidReason).success)this.invalidate("voidReason","Missing reason");
});
const postingSchema=new Schema({
 organizationId:org,entryId:{type:oid,ref:"LedgerEntry",required:true,immutable:true},accountId:{type:oid,ref:"FinanceAccount",required:true,immutable:true},
 revision:{...revision,immutable:true},ordinal:{type:Number,required:true,min:0,max:3,immutable:true,validate:Number.isSafeInteger},
 effectiveDate:{...date,immutable:true},signedPaise:{type:Number,required:true,min:-maxPaise,max:maxPaise,immutable:true,validate:(v:number)=>Number.isSafeInteger(v)&&v!==0},
 createdBy:{...actor,immutable:true},operation:{type:String,enum:["apply","reverse"] as const,required:true,immutable:true},
},{timestamps:true});
postingSchema.index({organizationId:1,entryId:1,revision:1,ordinal:1},{unique:true});
postingSchema.index({organizationId:1,accountId:1,effectiveDate:1});
const workerPaymentSchema=new Schema({...base,ledgerEntryId:{type:oid,ref:"LedgerEntry",required:true,immutable:true},workerId:{type:oid,ref:"Worker",required:true,immutable:true},workerNameSnapshot:{...named(120),immutable:true},
 accountId:{type:oid,ref:"FinanceAccount",required:true},siteId:{type:oid,ref:"Site",required:true},date,amountPaise:amount,type:{type:String,enum:paymentTypes,required:true},mode:{type:String,enum:workerPaymentModes,required:true},
 reference:txt(100),note:txt(500),status,voidReason:txt(300),
},{timestamps:true});
workerPaymentSchema.index({organizationId:1,ledgerEntryId:1},{unique:true});
workerPaymentSchema.index({organizationId:1,workerId:1,date:1,status:1});
workerPaymentSchema.index({organizationId:1,siteId:1,date:1});
workerPaymentSchema.pre("validate",function(){if(this.status==="void"&&!cleanText(300,3).safeParse(this.voidReason).success)this.invalidate("voidReason","Missing reason");});
// Independent labour payments. The legacy mirror collection is retained untouched.
const labourPaymentSchema=new Schema({...base,creationKey:{type:String,required:true,immutable:true,match:/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/},
 workerId:{type:oid,ref:"Worker",required:true,immutable:true},siteId:{type:oid,ref:"Site",required:true,immutable:true},date,amountPaise:amount,
 type:{type:String,enum:["upad","paghar"] as const,required:true,immutable:true},note:txt(500),status,voidReason:txt(300),
},{timestamps:true});
labourPaymentSchema.index({organizationId:1,creationKey:1},{unique:true});
labourPaymentSchema.index({organizationId:1,workerId:1,date:1,status:1});
labourPaymentSchema.pre("validate",function(){if(this.status==="void"&&!cleanText(300,3).safeParse(this.voidReason).success)this.invalidate("voidReason","Missing reason");});
function getModel<S extends Schema>(n:string,schema:S,collection:string):Model<InferSchemaType<S>>{
 schema.set("autoCreate",false);schema.set("autoIndex",false);
 return (models[n]??model(n,schema,collection)) as unknown as Model<InferSchemaType<S>>;
}
export const FinanceAccount=getModel("FinanceAccount",accountSchema,"finance_accounts");
export const FinanceCategory=getModel("FinanceCategory",categorySchema,"finance_categories");
export const LedgerEntry=getModel("LedgerEntry",entrySchema,"ledger_entries");
export const LedgerPosting=getModel("LedgerPosting",postingSchema,"ledger_postings");
export const WorkerPayment=getModel("WorkerPayment",workerPaymentSchema,"worker_payments");
export const LabourPayment=getModel("LabourPayment",labourPaymentSchema,"labour_payments");
export async function ensureFinanceIndexes(){await Promise.all([FinanceAccount,FinanceCategory,LedgerEntry,LedgerPosting,WorkerPayment,LabourPayment].map(ensureModelIndexes));}
