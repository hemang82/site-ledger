"use server";
import {z} from "zod";
import {revalidatePath} from "next/cache";
import {requireTenant} from "@/modules/auth/session";
import {Role,Audit} from "@/modules/auth/models";
import {connectDB} from "@/lib/db";
import {permissions,delegablePermissions} from "./policy";
import {mayManage} from "./management";
export async function saveRole(_:string,form:FormData):Promise<string>{
 const ctx=await requireTenant();
 if(!mayManage(ctx.owner,String(ctx.organization._id),form.get("organizationId")))return "role_error";
 const result=z.object({roleId:z.union([z.literal(""),z.string().regex(/^[a-f0-9]{24}$/i)]),name:z.string().trim().min(2).max(80),permissions:z.array(z.enum(permissions)).min(1).max(permissions.length).refine(keys=>keys.every(k=>(delegablePermissions as readonly string[]).includes(k)))}).safeParse({roleId:form.get("roleId"),name:form.get("name"),permissions:form.getAll("permissions")});
 if(!result.success)return "role_error";
 try{
   const db=await connectDB();
   await db.connection.transaction(async session=>{
     const values={name:result.data.name,permissions:[...new Set(result.data.permissions)]};
     const role=result.data.roleId?await Role.findOneAndUpdate({_id:result.data.roleId,organizationId:ctx.organization._id,active:true},{$set:values},{session,new:true}):(await Role.create([{organizationId:ctx.organization._id,...values}],{session}))[0];
     if(!role)throw new Error("Role not found");
     await Audit.create([{organizationId:ctx.organization._id,actorId:ctx.user._id,action:result.data.roleId?"role.update":"role.create",entityId:role._id,details:values}],{session});
   });
 }catch{return "role_error";}
 revalidatePath("/workspace/roles");revalidatePath("/workspace/team");
 return result.data.roleId?"role_saved":"role_created";
}
