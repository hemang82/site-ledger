"use server";
import {z} from "zod";
import {revalidatePath} from "next/cache";
import type {ClientSession,Types} from "mongoose";
import {connectDB} from "@/lib/db";
import {requirePlatformAdmin} from "@/modules/platform/guard";
import {requireTenant} from "@/modules/auth/session";
import {Organization} from "@/modules/auth/models";
import {PlatformAudit} from "@/modules/platform/models";
import {objectIdSchema} from "@/modules/auth/validation";
import {SubscriptionPlan,SubscriptionPayment,SubscriptionPeriod} from "./models";
import {planInput,paymentInput,parsePaidDate,periodEnd,noteSchema,planFeatures} from "./policy";
import {limit} from "@/modules/auth/throttle";

function refresh(){
 for(const path of ["/admin","/admin/companies","/admin/plans","/admin/payments","/admin/subscriptions","/workspace","/workspace/subscription"])revalidatePath(path);
 revalidatePath("/admin/companies/[id]","page");
}
function duplicate(error:unknown){return typeof error==="object"&&error!==null&&"code" in error&&error.code===11000;}
function snapshot(plan:{_id:Types.ObjectId;name:string;version:number;monthly:number;yearly:number;trialDays:number;siteLimit:number;userLimit:number;features:(typeof planFeatures[number])[]}){
 return {planId:plan._id,name:plan.name,version:plan.version,monthly:plan.monthly,yearly:plan.yearly,trialDays:plan.trialDays,siteLimit:plan.siteLimit,userLimit:plan.userLimit,features:plan.features};
}
// All lifecycle operations serialize on the company document. The transaction
// retries write conflicts and reads fresh state before allocating a period.
async function lockCompany(id:string,session:ClientSession){
 return Organization.findOneAndUpdate({_id:id,status:{$ne:"suspended"}},{$inc:{billingRevision:1}},{new:true,session}).orFail();
}
async function audit(actorId:string|Types.ObjectId,action:string,entityId:string|Types.ObjectId,details:object,session:ClientSession){
 await PlatformAudit.create([{actorId,action,entityId,details}],{session});
}
export async function savePlan(_:string,form:FormData):Promise<string>{
 const admin=await requirePlatformAdmin();
 const parsed=planInput.safeParse({...Object.fromEntries(form),features:form.getAll("features")});
 const id=form.get("planId"),version=form.get("version");
 if(!parsed.success||typeof id!=="string"||(id!==""&&(!objectIdSchema.safeParse(id).success||typeof version!=="string"||!/^\d{1,7}$/.test(version))))return "billing_invalid";
 try{
  const db=await connectDB();
  await db.connection.transaction(async session=>{
   const values={...parsed.data,nameKey:parsed.data.name.normalize("NFKC").toLowerCase()};
   const plan=id?await SubscriptionPlan.findOneAndUpdate({_id:id,version:Number(version)},{$set:values,$inc:{version:1}},{new:true,runValidators:true,session}).orFail():(await SubscriptionPlan.create([{...values,version:1,createdBy:admin._id}],{session}))[0];
   await audit(admin._id,id?"plan.update":"plan.create",plan._id,{version:plan.version},session);
  });
 }catch(error){return duplicate(error)?"plan_duplicate":"billing_conflict";}
 refresh();return "plan_saved";
}
export async function togglePlan(_:string,form:FormData):Promise<string>{
 const admin=await requirePlatformAdmin();
 const p=z.object({planId:objectIdSchema,active:z.enum(["true","false"]),version:z.string().regex(/^\d{1,7}$/)}).safeParse(Object.fromEntries(form));
 if(!p.success)return "billing_invalid";
 try{
  const db=await connectDB();
  await db.connection.transaction(async session=>{
   const active=p.data.active==="true";
   const plan=await SubscriptionPlan.findOneAndUpdate({_id:p.data.planId,version:Number(p.data.version),active:!active},{$set:{active},$inc:{version:1}},{session,new:true,runValidators:true}).orFail();
   await audit(admin._id,"plan.availability",plan._id,{active},session);
  });
 }catch{return "billing_conflict";}
 refresh();return "plan_saved";
}
export async function startTrial(_:string,form:FormData):Promise<string>{
 const admin=await requirePlatformAdmin();
 const p=z.object({organizationId:objectIdSchema,planId:objectIdSchema,version:z.string().regex(/^\d{1,7}$/)}).safeParse(Object.fromEntries(form));
 if(!p.success)return "billing_invalid";
 try{
  const db=await connectDB();
  const result=await db.connection.transaction(async session=>{
   const org=await lockCompany(p.data.organizationId,session);
   if(await SubscriptionPeriod.exists({organizationId:org._id}).session(session)||await SubscriptionPayment.exists({organizationId:org._id,status:"pending"}).session(session))return "trial_unavailable";
   const plan=await SubscriptionPlan.findOne({_id:p.data.planId,version:Number(p.data.version),active:true,trialDays:{$gt:0}}).session(session);
   if(!plan)return "billing_conflict";
   const now=new Date();
   const [period]=await SubscriptionPeriod.create([{organizationId:org._id,kind:"trial",plan:snapshot(plan),startsAt:now,endsAt:new Date(+now+plan.trialDays*86400000),createdBy:admin._id}],{session});
   await Organization.updateOne({_id:org._id},{$set:{status:"active"}},{session});
   await audit(admin._id,"subscription.trial",period._id,{organizationId:org._id},session);
   return "trial_started";
  });
  refresh();return result;
 }catch{return "billing_conflict";}
}
async function submitPayment(actorId:string,input:z.infer<typeof paymentInput>,isAdmin:boolean){
 const paidAt=parsePaidDate(input.paidDate);
 if(!paidAt)return "billing_invalid";
 try{
  const db=await connectDB();
  if(!await limit("subscription_submit",actorId,30))return "too_many";
  const result=await db.connection.transaction(async session=>{
   const org=await lockCompany(input.organizationId,session);
   if(!isAdmin&&String(org.ownerId)!==actorId)return "no_access";
   const plan=await SubscriptionPlan.findOne({_id:input.planId,version:input.version,active:true}).session(session);
   if(!plan||input.amount!==plan[input.cycle])return "payment_price_changed";
   if(await SubscriptionPayment.exists({organizationId:org._id,status:"pending"}).session(session))return "payment_pending_exists";
   const [payment]=await SubscriptionPayment.create([{organizationId:org._id,plan:snapshot(plan),cycle:input.cycle,amountPaise:input.amount,method:input.method,reference:input.reference,paidAt,note:input.note,submittedBy:actorId}],{session});
   await audit(actorId,"payment.submit",payment._id,{organizationId:org._id},session);
   return "payment_submitted";
  });
  refresh();return result;
 }catch(error){return duplicate(error)?"payment_duplicate":"billing_conflict";}
}
export async function submitOwnerPayment(_:string,form:FormData):Promise<string>{
 const p=paymentInput.safeParse(Object.fromEntries(form));
 if(!p.success)return "billing_invalid";
 const ctx=await requireTenant(p.data.organizationId);
 if(!ctx.owner)return "no_access";
 return submitPayment(String(ctx.user._id),p.data,false);
}
export async function submitAdminPayment(_:string,form:FormData):Promise<string>{
 const admin=await requirePlatformAdmin();
 const p=paymentInput.safeParse(Object.fromEntries(form));
 if(!p.success)return "billing_invalid";
 return submitPayment(String(admin._id),p.data,true);
}
export async function reviewPayment(_:string,form:FormData):Promise<string>{
 const admin=await requirePlatformAdmin();
 const p=z.object({paymentId:objectIdSchema,decision:z.enum(["approved","rejected"]),note:noteSchema.refine(v=>v.length>=3)}).safeParse(Object.fromEntries(form));
 if(!p.success)return "billing_invalid";
 try{
  const db=await connectDB();
  const result=await db.connection.transaction(async session=>{
   const payment=await SubscriptionPayment.findOne({_id:p.data.paymentId,status:"pending"}).session(session);
   if(!payment)return "billing_conflict";
   // Reject a payment even when the company is suspended; approval never bypasses suspension.
   const org=p.data.decision==="approved"?await lockCompany(String(payment.organizationId),session):await Organization.findOneAndUpdate({_id:payment.organizationId},{$inc:{billingRevision:1}},{session,new:true}).orFail();
   const now=new Date();
   payment.status=p.data.decision;payment.reviewedBy=admin._id;payment.reviewedAt=now;payment.reviewNote=p.data.note;
   await payment.save({session});
   if(p.data.decision==="approved"){
    const latest=await SubscriptionPeriod.findOne({organizationId:org._id}).sort({endsAt:-1}).session(session);
    // Preserve all purchased/trial time; a renewal or changed plan starts after the last period.
    const startsAt=latest&&latest.endsAt>now?latest.endsAt:now;
    if(!payment.plan||!payment.cycle||payment.amountPaise!==payment.plan[payment.cycle as "monthly"|"yearly"])throw new Error("Invalid payment snapshot");
    await SubscriptionPeriod.create([{organizationId:org._id,kind:"paid",plan:payment.plan,cycle:payment.cycle,paymentId:payment._id,startsAt,endsAt:periodEnd(startsAt,payment.cycle as "monthly"|"yearly"),createdBy:admin._id}],{session});
    await Organization.updateOne({_id:org._id},{$set:{status:"active"}},{session});
   }
   await audit(admin._id,"payment."+p.data.decision,payment._id,{organizationId:org._id,reviewNote:p.data.note},session);
   return p.data.decision==="approved"?"payment_approved":"payment_rejected";
  });
  refresh();return result;
 }catch{return "billing_conflict";}
}
