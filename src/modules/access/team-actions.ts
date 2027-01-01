"use server";
import {z} from "zod";
import {Types} from "mongoose";
import {revalidatePath} from "next/cache";
import {redirect} from "next/navigation";
import {cookies} from "next/headers";
import {connectDB} from "@/lib/db";
import {requireTenant,getViewer,startSession,TENANT_COOKIE} from "@/modules/auth/session";
import {Role,Membership,User,Invitation,Audit,ensureAuthIndexes} from "@/modules/auth/models";
import {emailSchema,inviteAcceptanceSchema,objectIdSchema} from "@/modules/auth/validation";
import {digestToken,newToken,hashPassword} from "@/modules/auth/crypto";
import {emailAuthEnabled} from "@/modules/auth/email-policy";
import {mailConfigured,sendAccountLink} from "@/modules/auth/mail";
import {limit} from "@/modules/auth/throttle";
import {Site} from "../masters/models";
import {lockMasterOrg,enforceMemberCapacity,MasterError} from "../masters/access";
import {mayManage,mayChangeMember,invitationIdentity} from "./management";
const id=objectIdSchema;
export async function inviteMember(_:string,form:FormData):Promise<string>{
 if(!emailAuthEnabled())return "email_paused";
 const ctx=await requireTenant();
 if(!mayManage(ctx.owner,String(ctx.organization._id),form.get("organizationId")))return "no_access";
 const parsed=z.object({email:emailSchema,roleId:id}).safeParse(Object.fromEntries(form));
 if(!parsed.success)return "team_error";
 if(!mailConfigured())return "setup_required";
 try{
  const db=await connectDB();await ensureAuthIndexes();
  const org=ctx.organization._id;
  if(!await limit("invite",String(org),30))return "too_many";
  const token=newToken();
  await db.connection.transaction(async session=>{
   const role=await Role.findOne({_id:parsed.data.roleId,organizationId:org,active:true}).session(session);
   if(!role)throw new Error("Invalid role");
   const user=await User.findOne({email:parsed.data.email}).session(session);
   if(user?.platformRole==="super_admin")throw new Error("Platform account not eligible");
   if(user&&await Membership.exists({organizationId:org,userId:user._id}).session(session))throw new Error("Already member");
   const invitation=await Invitation.findOneAndUpdate({organizationId:org,email:parsed.data.email},{$set:{roleId:role._id,tokenHash:digestToken(token),expiresAt:new Date(Date.now()+172800000),invitedBy:ctx.user._id}},{upsert:true,new:true,session,runValidators:true});
   await Audit.create([{organizationId:org,actorId:ctx.user._id,action:"invite.issue",entityId:invitation._id}],{session});
  });
  await sendAccountLink(parsed.data.email,token,"invite");
 }catch{return "team_error";}
 revalidatePath("/workspace/team");return "invitation_sent";
}
export async function revokeInvite(_:string,form:FormData):Promise<string>{
 const ctx=await requireTenant();
 if(!mayManage(ctx.owner,String(ctx.organization._id),form.get("organizationId")))return "no_access";
 const parsed=id.safeParse(form.get("invitationId"));if(!parsed.success)return "team_error";
 try{
  const db=await connectDB();
  await db.connection.transaction(async session=>{
   const i=await Invitation.findOneAndDelete({_id:parsed.data,organizationId:ctx.organization._id},{session});
   if(!i)throw new Error("Not found");
   await Audit.create([{organizationId:ctx.organization._id,actorId:ctx.user._id,action:"invite.revoke",entityId:i._id}],{session});
  });
 }catch{return "team_error";}
 revalidatePath("/workspace/team");return "team_saved";
}
export async function updateMember(_:string,form:FormData):Promise<string>{
 const ctx=await requireTenant();
 if(!mayManage(ctx.owner,String(ctx.organization._id),form.get("organizationId")))return "no_access";
 const parsed=z.object({memberId:id,roleId:id,status:z.enum(["active","inactive"]),siteAccess:z.enum(["all","assigned"]).optional(),assignedSiteIds:z.array(id).max(5000).refine(v=>new Set(v).size===v.length)}).safeParse({...Object.fromEntries(form),assignedSiteIds:form.getAll("assignedSiteIds")});
 if(!parsed.success)return "team_error";
 try{
  const db=await connectDB();
  await db.connection.transaction(async session=>{
   const org=await lockMasterOrg(ctx.organization._id,session);
   if(String(org.ownerId)!==String(ctx.user._id))throw new MasterError("no_access");
   const member=await Membership.findOne({_id:parsed.data.memberId,organizationId:ctx.organization._id}).session(session);
   if(!member||!mayChangeMember(String(ctx.organization.ownerId),String(member.userId)))throw new Error("Protected member");
   const role=await Role.findOne({_id:parsed.data.roleId,organizationId:ctx.organization._id,active:true}).session(session);
   if(!role)throw new Error("Invalid role");
   if(member.status!=="active"&&parsed.data.status==="active")await enforceMemberCapacity(ctx.organization._id,session);
   if(parsed.data.siteAccess){
    const ids=parsed.data.siteAccess==="assigned"?parsed.data.assignedSiteIds:[];
    if(ids.length!==await Site.countDocuments({organizationId:ctx.organization._id,_id:{$in:ids}}).session(session))throw new MasterError("site_assignment_invalid");
    member.siteAccess=parsed.data.siteAccess;
    member.assignedSiteIds=ids.map(v=>new Types.ObjectId(v));
   }
   member.roleId=role._id;member.status=parsed.data.status;await member.save({session});
   await Audit.create([{organizationId:ctx.organization._id,actorId:ctx.user._id,action:"member.update",entityId:member._id,details:{roleId:role._id,status:member.status,siteAccess:member.siteAccess,assignedSiteIds:member.assignedSiteIds}}],{session});
  });
 }catch(error){return error instanceof MasterError?error.message:"team_error";}
 revalidatePath("/workspace/team");revalidatePath("/workspace/sites");return "team_saved";
}
export async function acceptInvitation(_:string,form:FormData):Promise<string>{
 if(!emailAuthEnabled())return "email_paused";
 const parsed=inviteAcceptanceSchema.safeParse(Object.fromEntries(form));
 if(!parsed.success)return "invalid_token";
 let target:{userId:string;organizationId:string;newUser:boolean}|null=null;
 try{
  const db=await connectDB();await ensureAuthIndexes();
  if(!await limit("invite_accept","global",100))return "too_many";
  const query={tokenHash:digestToken(parsed.data.token),expiresAt:{$gt:new Date()}};
  const invitation=await Invitation.findOne(query).lean();
  if(!invitation)return "invalid_token";
  const viewer=await getViewer();
  const existing=await User.findOne({email:invitation.email}).lean();
  if(!invitationIdentity(invitation.email,viewer?.email??null,!!existing))return "invite_signin";
  if(existing?.platformRole==="super_admin"||viewer?.platformRole==="super_admin")return "no_access";
  if(existing&&(!viewer||String(viewer._id)!==String(existing._id)))return "invite_signin";
  let passwordHash:string|undefined;
  if(!existing){
   if(!parsed.data.name||parsed.data.name.length<2||!parsed.data.password||parsed.data.password.length<12)return "invalid_registration";
   passwordHash=await hashPassword(parsed.data.password);
  }
  target=await db.connection.transaction(async session=>{
   const i=await Invitation.findOneAndDelete(query,{session});
   if(!i)return null;
   await lockMasterOrg(i.organizationId,session);
   await enforceMemberCapacity(i.organizationId,session);
   if(!await Role.exists({_id:i.roleId,organizationId:i.organizationId,active:true}).session(session))throw new Error("Unavailable role");
   const current=await User.findOne({email:i.email}).session(session);
   if(current&&(!viewer||String(current._id)!==String(viewer._id)||current.status!=="active"||current.platformRole==="super_admin"||!current.verifiedAt))throw new Error("Identity changed");
   if(!current&&!passwordHash)throw new Error("Missing credentials");
   const user=current??(await User.create([{name:parsed.data.name,email:i.email,passwordHash,verifiedAt:new Date()}],{session}))[0];
   if(await Membership.exists({organizationId:i.organizationId,userId:user._id}).session(session))throw new Error("Already member");
   const [member]=await Membership.create([{organizationId:i.organizationId,userId:user._id,roleId:i.roleId,siteAccess:"all"}],{session});
   await Audit.create([{organizationId:i.organizationId,actorId:user._id,action:"invite.accept",entityId:member._id}],{session});
   return {userId:String(user._id),organizationId:String(i.organizationId),newUser:!current};
  });
  if(!target)return "invalid_token";
  if(target.newUser)await startSession(target.userId);
  (await cookies()).set(TENANT_COOKIE,target.organizationId,{httpOnly:true,sameSite:"lax",secure:process.env.NODE_ENV==="production",path:"/",maxAge:604800});
 }catch(error){return error instanceof MasterError?error.message:"team_error";}
 redirect("/workspace");
}
