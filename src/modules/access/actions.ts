"use server";
import {z} from "zod";
import {revalidatePath} from "next/cache";
import {requireTenant} from "@/modules/auth/session";
import {Role,Audit} from "@/modules/auth/models";
import {connectDB} from "@/lib/db";
import {permissions} from "./policy";
export async function createRole(_:string,form:FormData):Promise<string>{
 const ctx=await requireTenant();
 // Only the owner may delegate access until staff administration is implemented.
 if(!ctx.owner)return "role_error";
 const result=z.object({name:z.string().trim().min(2).max(80),permissions:z.array(z.enum(permissions)).min(1).max(permissions.length)}).safeParse({name:form.get("name"),permissions:form.getAll("permissions")});
 if(!result.success)return "role_error";
 try{
   const db=await connectDB();
   await db.connection.transaction(async session=>{
     const [role]=await Role.create([{organizationId:ctx.organization._id,name:result.data.name,permissions:[...new Set(result.data.permissions)]}],{session});
     await Audit.create([{organizationId:ctx.organization._id,actorId:ctx.user._id,action:"role.create",entityId:role._id,details:{name:role.name,permissions:role.permissions}}],{session});
   });
 }catch{return "role_error";}
 revalidatePath("/workspace/roles");
 return "role_created";
}
