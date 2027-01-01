import "server-only";
import {Schema,model,models,type Model,type InferSchemaType} from "mongoose";
import {ensureModelIndexes} from "../../lib/model-indexes";
import {cycles,maxPaise,paymentMethods,planFeatures} from "./policy";
import {nameSchema} from "../auth/validation";
const oid=Schema.Types.ObjectId;
const integer=(min:number,max:number)=>({type:Number,required:true,min,max,validate:Number.isSafeInteger});
const amount=integer(1,maxPaise);
const name={type:String,required:true,trim:true,validate:(v:string)=>nameSchema(80).safeParse(v).success};
const features={type:[{type:String,enum:planFeatures}],required:true,validate:(v:string[])=>v.length>0&&new Set(v).size===v.length};
const terms={
 name,monthly:amount,yearly:amount,trialDays:integer(0,90),siteLimit:integer(1,100000),userLimit:integer(1,100000),features,
 version:integer(1,9999999)
};
const planSchema=new Schema({
 ...terms,nameKey:{type:String,required:true,unique:true},active:{type:Boolean,required:true,default:true},
 createdBy:{type:oid,ref:"User",required:true}
},{timestamps:true});
planSchema.index({active:1,name:1});
const snapshotSchema=new Schema({...terms,planId:{type:oid,ref:"SubscriptionPlan",required:true}},{_id:false});
const paymentSchema=new Schema({
 organizationId:{type:oid,ref:"Organization",required:true},
 plan:{type:snapshotSchema,required:true,immutable:true},cycle:{type:String,enum:cycles,required:true,immutable:true},
 amountPaise:{...amount,immutable:true},method:{type:String,enum:paymentMethods,required:true,immutable:true},
 reference:{type:String,required:true,uppercase:true,trim:true,match:/^[A-Z0-9][A-Z0-9./_-]{2,99}$/,immutable:true},
 paidAt:{type:Date,required:true,immutable:true},note:{type:String,maxlength:300},
 submittedBy:{type:oid,ref:"User",required:true,immutable:true},
 status:{type:String,enum:["pending","approved","rejected"],default:"pending",required:true},
 reviewedBy:{type:oid,ref:"User"},reviewedAt:Date,reviewNote:{type:String,maxlength:300},
},{timestamps:true});
paymentSchema.pre("validate",function(){
 if(this.plan&&this.cycle&&this.amountPaise!==this.plan[this.cycle])this.invalidate("amountPaise","Amount must equal snapshotted price");
 if(this.status==="pending"&&(this.reviewedBy||this.reviewedAt||this.reviewNote))this.invalidate("status","Pending record cannot have review fields");
 if(this.status!=="pending"&&(!this.reviewedBy||!this.reviewedAt||!this.reviewNote||this.reviewNote.trim().length<3))this.invalidate("status","Review requires actor, date and note");
});
paymentSchema.index({method:1,reference:1},{unique:true,partialFilterExpression:{status:{$in:["pending","approved"]}}});
paymentSchema.index({organizationId:1},{unique:true,partialFilterExpression:{status:"pending"}});
paymentSchema.index({organizationId:1,createdAt:-1});
paymentSchema.index({status:1,createdAt:-1});
const periodSchema=new Schema({
 organizationId:{type:oid,ref:"Organization",required:true,immutable:true},
 kind:{type:String,enum:["trial","paid"],required:true,immutable:true},
 plan:{type:snapshotSchema,required:true,immutable:true},
 cycle:{type:String,enum:cycles,immutable:true},
 paymentId:{type:oid,ref:"SubscriptionPayment",immutable:true},
 startsAt:{type:Date,required:true,immutable:true},endsAt:{type:Date,required:true,immutable:true},
 createdBy:{type:oid,ref:"User",required:true,immutable:true},
},{timestamps:true});
periodSchema.index({organizationId:1,endsAt:-1});
periodSchema.index({organizationId:1,kind:1},{unique:true,partialFilterExpression:{kind:"trial"}});
periodSchema.index({paymentId:1},{unique:true,partialFilterExpression:{paymentId:{$type:"objectId"}}});
periodSchema.pre("validate",function(){
 if(this.endsAt<=this.startsAt)this.invalidate("endsAt","Period end must follow start");
 if(this.kind==="trial"&&(this.paymentId||this.cycle||this.plan?.trialDays===0))this.invalidate("kind","Invalid trial");
 if(this.kind==="paid"&&(!this.paymentId||!this.cycle))this.invalidate("kind","Paid period requires payment and cycle");
});
function getModel<S extends Schema>(name:string,schema:S,collection:string):Model<InferSchemaType<S>>{
 schema.set("autoCreate",false);schema.set("autoIndex",false);
 return (models[name]??model(name,schema,collection)) as unknown as Model<InferSchemaType<S>>;
}
export const SubscriptionPlan=getModel("SubscriptionPlan",planSchema,"subscription_plans");
export const SubscriptionPayment=getModel("SubscriptionPayment",paymentSchema,"subscription_payments");
export const SubscriptionPeriod=getModel("SubscriptionPeriod",periodSchema,"subscription_periods");
export async function ensureBillingIndexes(){await Promise.all([SubscriptionPlan,SubscriptionPayment,SubscriptionPeriod].map(ensureModelIndexes));}
