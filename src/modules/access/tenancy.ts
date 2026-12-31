"use server";
import {cookies} from "next/headers";
import {redirect} from "next/navigation";
import {requireTenant,TENANT_COOKIE} from "@/modules/auth/session";
export async function switchWorkspace(form:FormData){
 const id=form.get("organizationId");
 if(typeof id!=="string"||! /^[a-f0-9]{24}$/i.test(id))redirect("/workspace");
 const ctx=await requireTenant(id);
 (await cookies()).set(TENANT_COOKIE,String(ctx.organization._id),{httpOnly:true,sameSite:"lax",secure:process.env.NODE_ENV==="production",path:"/",maxAge:604800});
 redirect("/workspace");
}
