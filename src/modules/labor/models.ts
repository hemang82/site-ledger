import "server-only";
import {Schema,model,models,type Model,type InferSchemaType} from "mongoose";
import {ensureModelIndexes} from "../../lib/model-indexes";
import {nameSchema} from "../auth/validation";
import {cleanText,dateOnlySchema,nameKey,phoneSchema} from "../masters/policy";
import {maxRatePaise,maxOpeningPaise,tradeCodes} from "./policy";
const oid=Schema.Types.ObjectId;
const organizationId={type:oid,ref:"Organization",required:true,immutable:true};
const actor={type:oid,ref:"User",required:true};
const base={organizationId,revision:{type:Number,required:true,default:1,min:1,max:999999999,validate:Number.isSafeInteger},createdBy:{...actor,immutable:true},updatedBy:actor};
const name=(max:number)=>({type:String,required:true,trim:true,validate:(v:string)=>nameSchema(max).safeParse(v).success});
const phone={type:String,default:"",validate:(v:string)=>phoneSchema.safeParse(v).success};
const notes={type:String,default:"",validate:(v:string)=>cleanText(1000).safeParse(v).success};
const named={...base,nameKey:{type:String,required:true},archived:{type:Boolean,required:true,default:false}};
const tradeSchema=new Schema({...named,name:name(80)},{timestamps:true});
tradeSchema.index({organizationId:1,nameKey:1},{unique:true});
tradeSchema.index({organizationId:1,archived:1,name:1});
tradeSchema.pre("validate",function(){if(this.nameKey!==nameKey(this.name))this.invalidate("nameKey","Invalid trade key");});
const contractorSchema=new Schema({...named,name:name(120),phone,contactPerson:{type:String,default:"",validate:(v:string)=>cleanText(120).safeParse(v).success},notes},{timestamps:true});
contractorSchema.index({organizationId:1,nameKey:1},{unique:true});
contractorSchema.index({organizationId:1,archived:1,name:1});
contractorSchema.pre("validate",function(){if(this.nameKey!==nameKey(this.name))this.invalidate("nameKey","Invalid contractor key");});
const workerSchema=new Schema({
 ...base,creationKey:{type:String,required:true,immutable:true,match:/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i},
 name:name(120),phone,siteId:{type:oid,ref:"Site",required:true},tradeCode:{type:String,enum:tradeCodes,required:true},tradeId:{type:oid,ref:"WorkerTrade",default:null},
 contractorId:{type:oid,ref:"Contractor",default:null},
 dailyRatePaise:{type:Number,required:true,min:1,max:maxRatePaise,validate:Number.isSafeInteger},
 otRatePaise:{type:Number,required:true,min:0,max:maxRatePaise,validate:Number.isSafeInteger},
 openingBalancePaise:{type:Number,required:true,min:-maxOpeningPaise,max:maxOpeningPaise,validate:Number.isSafeInteger},
 joinedOn:{type:String,required:true,validate:(v:string)=>dateOnlySchema.safeParse(v).success},
 notes,active:{type:Boolean,required:true,default:true},
},{timestamps:true});
workerSchema.index({organizationId:1,creationKey:1},{unique:true});
workerSchema.index({organizationId:1,siteId:1,active:1,name:1});
workerSchema.index({organizationId:1,active:1,name:1});
workerSchema.index({organizationId:1,tradeId:1});
workerSchema.index({organizationId:1,contractorId:1});
workerSchema.pre("validate",function(){if((this.tradeCode==="custom")!==!!this.tradeId)this.invalidate("tradeId","Invalid trade link");});
function getModel<S extends Schema>(n:string,schema:S,collection:string):Model<InferSchemaType<S>>{
 schema.set("autoCreate",false);schema.set("autoIndex",false);
 return (models[n]??model(n,schema,collection)) as unknown as Model<InferSchemaType<S>>;
}
export const Worker=getModel("Worker",workerSchema,"workers");
export const WorkerTrade=getModel("WorkerTrade",tradeSchema,"worker_trades");
export const Contractor=getModel("Contractor",contractorSchema,"contractors");
export async function ensureLaborIndexes(){await Promise.all([Worker,WorkerTrade,Contractor].map(ensureModelIndexes));}
