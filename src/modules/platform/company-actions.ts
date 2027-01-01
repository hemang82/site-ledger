"use server";
import {z} from "zod";
import {revalidatePath} from "next/cache";
import {connectDB} from "@/lib/db";
import {requirePlatformAdmin} from "./guard";
import {Organization} from "@/modules/auth/models";
import {PlatformAudit} from "./models";
import {objectIdSchema,nameSchema} from "@/modules/auth/validation";
import {noteSchema} from "@/modules/billing/policy";
export async function updateCompany(_:string,form:FormData):Promise<string>{
 const admin=await requirePlatformAdmin();
 const p=z.object({organizationId:objectIdSchema,name:nameSchema(120),previousName:nameSchema(120),previousStatus:z.enum(["pending","active","suspended"]),status:z.enum(["pending","active","suspended"]),reason:noteSchema.refine(v=>v.length>=3)}).safeParse(Object.fromEntries(form));
 if(!p.success)return "billing_invalid";
 try{
  const db=await connectDB();
  await db.connection.transaction(async session=>{
   const org=await Organization.findOneAndUpdate({_id:p.data.organizationId,name:p.data.previousName,status:p.data.previousStatus},{$set:{name:p.data.name,status:p.data.status},$inc:{billingRevision:1}},{session,new:true,runValidators:true}).orFail();
   await PlatformAudit.create([{actorId:admin._id,action:"company.update",entityId:org._id,details:{previousStatus:p.data.previousStatus,status:org.status,previousName:p.data.previousName,name:org.name,reason:p.data.reason}}],{session});
  });
 }catch{return "billing_conflict";}
 revalidatePath("/admin");revalidatePath("/admin/companies");revalidatePath("/admin/companies/"+p.data.organizationId);revalidatePath("/workspace");
 return "company_saved";
}
