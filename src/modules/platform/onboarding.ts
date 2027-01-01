"use server";
import {z} from "zod";
import {revalidatePath} from "next/cache";
import {redirect} from "next/navigation";
import {requirePlatformAdmin} from "./guard";
import {connectDB} from "@/lib/db";
import {User,Organization,Membership,ensureAuthIndexes} from "@/modules/auth/models";
import {OwnerInvite,PlatformAudit,ensurePlatformIndexes} from "./models";
import {emailSchema,nameSchema,inviteAcceptanceSchema,objectIdSchema} from "@/modules/auth/validation";
import {newToken,digestToken,hashPassword} from "@/modules/auth/crypto";
import {emailAuthEnabled} from "@/modules/auth/email-policy";
import {mailConfigured,sendAccountLink} from "@/modules/auth/mail";
import {limit} from "@/modules/auth/throttle";
import {getViewer,startSession,TENANT_COOKIE} from "@/modules/auth/session";
import {cookies} from "next/headers";
const id=objectIdSchema;

export async function inviteCompanyOwner(_:string,form:FormData):Promise<string>{
 if(!emailAuthEnabled())return "email_paused";
 const admin=await requirePlatformAdmin();
 const parsed=z.object({email:emailSchema,company:nameSchema(120)}).safeParse(Object.fromEntries(form));
 if(!parsed.success)return "company_error";
 if(!mailConfigured())return "setup_required";
 try{
  const db=await connectDB();await ensureAuthIndexes();await ensurePlatformIndexes();
  if(!await limit("owner_invite",String(admin._id),20))return "too_many";
  const token=newToken();
  await db.connection.transaction(async session=>{
   const user=await User.findOne({email:parsed.data.email}).session(session);
   if(user&&(user.platformRole==="super_admin"||user.status!=="active"||await Organization.exists({ownerId:user._id}).session(session)))throw new Error("Ineligible owner");
   const invite=await OwnerInvite.findOneAndUpdate({email:parsed.data.email},{$set:{company:parsed.data.company,tokenHash:digestToken(token),expiresAt:new Date(Date.now()+172800000),invitedBy:admin._id}},{upsert:true,new:true,session,runValidators:true});
   await PlatformAudit.create([{actorId:admin._id,action:"owner_invite.issue",entityId:invite._id}],{session});
  });
  await sendAccountLink(parsed.data.email,token,"owner_invite");
 }catch{return "company_error";}
 revalidatePath("/admin/companies");
 return "invitation_sent";
}
export async function revokeOwnerInvite(_:string,form:FormData):Promise<string>{
 const admin=await requirePlatformAdmin();
 const parsed=id.safeParse(form.get("invitationId"));if(!parsed.success)return "company_error";
 try{
  const db=await connectDB();
  await db.connection.transaction(async session=>{
   const invite=await OwnerInvite.findOneAndDelete({_id:parsed.data},{session});
   if(!invite)throw new Error("Not found");
   await PlatformAudit.create([{actorId:admin._id,action:"owner_invite.revoke",entityId:invite._id}],{session});
  });
 }catch{return "company_error";}
 revalidatePath("/admin/companies");return "company_saved";
}
export async function acceptOwnerInvite(_:string,form:FormData):Promise<string>{
 if(!emailAuthEnabled())return "email_paused";
 const parsed=inviteAcceptanceSchema.safeParse(Object.fromEntries(form));
 if(!parsed.success)return "invalid_token";
 try{
  const db=await connectDB();await ensureAuthIndexes();await ensurePlatformIndexes();
  if(!await limit("owner_accept","global",100))return "too_many";
  const query={tokenHash:digestToken(parsed.data.token),expiresAt:{$gt:new Date()}};
  const invitation=await OwnerInvite.findOne(query).lean();
  if(!invitation)return "invalid_token";
  const viewer=await getViewer();
  const existing=await User.findOne({email:invitation.email}).lean();
  if(existing?.platformRole==="super_admin"||viewer?.platformRole==="super_admin")return "no_access";
  // Existing identities must prove ownership via their own verified session.
  if(existing?(!viewer||String(existing._id)!==String(viewer._id)):!!viewer)return "invite_signin";
  let passwordHash:string|undefined;
  if(!existing){
   if(!parsed.data.name||parsed.data.name.length<2||!parsed.data.password||parsed.data.password.length<12)return "invalid_registration";
   passwordHash=await hashPassword(parsed.data.password);
  }
  const created=await db.connection.transaction(async session=>{
   const invite=await OwnerInvite.findOneAndDelete({...query,email:invitation.email},{session});
   if(!invite)return null;
   const current=await User.findOne({email:invite.email}).session(session);
   if(current&&(!viewer||String(current._id)!==String(viewer._id)||current.platformRole==="super_admin"||current.status!=="active"||!current.verifiedAt))throw new Error("Identity changed");
   if(!current&&!passwordHash)throw new Error("Missing credentials");
   const user=current??(await User.create([{name:parsed.data.name,email:invite.email,passwordHash,verifiedAt:new Date()}],{session}))[0];
   if(await Organization.exists({ownerId:user._id}).session(session))throw new Error("One company per owner");
   const [org]=await Organization.create([{name:invite.company,ownerId:user._id,status:"pending",registrationSource:"admin",createdBy:invite.invitedBy}],{session});
   await Membership.create([{organizationId:org._id,userId:user._id,siteAccess:"all",status:"active"}],{session});
   await PlatformAudit.create([{actorId:user._id,action:"owner_invite.accept",entityId:org._id,details:{invitedBy:invite.invitedBy}}],{session});
   return {id:String(org._id),userId:String(user._id),newUser:!current};
  });
  if(!created)return "invalid_token";
  if(created.newUser)await startSession(created.userId);
  (await cookies()).set(TENANT_COOKIE,created.id,{httpOnly:true,sameSite:"lax",secure:process.env.NODE_ENV==="production",path:"/",maxAge:604800});
 }catch{return "company_error";}
 redirect("/workspace");
}
