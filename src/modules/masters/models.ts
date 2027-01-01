import "server-only";
import {Schema,model,models,type Model,type InferSchemaType} from "mongoose";
import {ensureModelIndexes} from "../../lib/model-indexes";
import {nameSchema} from "../auth/validation";
import {clientFields,profileFields,cleanText,dateOnlySchema,nameKey,siteStatuses,ifscSchema} from "./policy";
import {maxPaise} from "../billing/policy";
const oid=Schema.Types.ObjectId;
const org={type:oid,ref:"Organization",required:true,immutable:true};
const actor={type:oid,ref:"User",required:true};
const name=(max:number)=>({type:String,required:true,trim:true,validate:(v:string)=>nameSchema(max).safeParse(v).success});
const optional=(max:number)=>({type:String,default:"",trim:true,maxlength:max});
const revision={type:Number,required:true,default:1,min:1,max:999999999,validate:Number.isSafeInteger};
const tax={stateCode:{type:String,required:true},pan:optional(10),gstin:optional(15)};
const profileSchema=new Schema({
 organizationId:{...org,unique:true},revision,legalName:name(120),proprietor:optional(120),address:{type:String,required:true,maxlength:500},city:name(100),district:name(100),pincode:{type:String,required:true},...tax,
 udyam:optional(19),udyamCategory:{type:String,enum:["","micro","small","medium"],default:""},signatory:optional(120),gstDefault:{type:String,enum:["none","18"],required:true},
 bankName:optional(100),branch:optional(100),ifsc:optional(11),bankLast4:optional(4),bankAccountEncrypted:{type:String,select:false,default:"",maxlength:200},
 updatedBy:actor,
},{timestamps:true});
profileSchema.pre("validate",function(){
 if(!profileFields.safeParse(this.toObject()).success)this.invalidate("legalName","Invalid company profile");
 if(this.bankAccountEncrypted){
  if(!/^v1:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+$/.test(this.bankAccountEncrypted)||!nameSchema(100).safeParse(this.bankName).success||!nameSchema(100).safeParse(this.branch).success||!ifscSchema.safeParse(this.ifsc).success||!/^\d{4}$/.test(this.bankLast4))this.invalidate("bankAccountEncrypted","Invalid bank details");
 }else if(this.bankName||this.branch||this.ifsc||this.bankLast4)this.invalidate("bankAccountEncrypted","Missing protected account");
});
const clientSchema=new Schema({
 organizationId:org,revision,name:name(120),nameKey:{type:String,required:true},billingAddress:{type:String,required:true,maxlength:500},...tax,
 contactPerson:optional(120),phone:optional(10),email:optional(254),archived:{type:Boolean,default:false,required:true},createdBy:{...actor,immutable:true},updatedBy:actor,
},{timestamps:true});
clientSchema.index({organizationId:1,nameKey:1},{unique:true});
clientSchema.index({organizationId:1,archived:1,name:1});
clientSchema.pre("validate",function(){
 if(!clientFields.safeParse(this.toObject()).success||this.nameKey!==nameKey(this.name))this.invalidate("name","Invalid client details");
});
const siteSchema=new Schema({
 organizationId:org,revision,name:name(120),nameKey:{type:String,required:true},location:{type:String,required:true,validate:(v:string)=>cleanText(500,3).safeParse(v).success},
 clientId:{type:oid,ref:"Client",default:null},startDate:{type:String,required:true,validate:(v:string)=>dateOnlySchema.safeParse(v).success},
 contractValuePaise:{type:Number,default:null,min:0,max:maxPaise,validate:(v:number|null)=>v===null||Number.isSafeInteger(v)},
 status:{type:String,enum:siteStatuses,required:true},gstApplicable:{type:Boolean,required:true},
 archived:{type:Boolean,default:false,required:true},createdBy:{...actor,immutable:true},updatedBy:actor,
},{timestamps:true});
siteSchema.index({organizationId:1,nameKey:1},{unique:true});
siteSchema.index({organizationId:1,archived:1,status:1,name:1});
siteSchema.index({organizationId:1,clientId:1});
siteSchema.pre("validate",function(){if(this.nameKey!==nameKey(this.name))this.invalidate("nameKey","Invalid normalized name");});
function getModel<S extends Schema>(n:string,schema:S,collection:string):Model<InferSchemaType<S>>{
 schema.set("autoCreate",false);schema.set("autoIndex",false);
 return (models[n]??model(n,schema,collection)) as unknown as Model<InferSchemaType<S>>;
}
export const CompanyProfile=getModel("CompanyProfile",profileSchema,"company_profiles");
export const Client=getModel("Client",clientSchema,"clients");
export const Site=getModel("Site",siteSchema,"sites");
export async function ensureMasterIndexes(){await Promise.all([CompanyProfile,Client,Site].map(ensureModelIndexes));}
