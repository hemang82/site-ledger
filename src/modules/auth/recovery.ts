"use server";
import {redirect} from "next/navigation";
import {connectDB} from "@/lib/db";
import {User,PasswordReset,Session,ensureAuthIndexes} from "./models";
import {digestToken,newToken,hashPassword} from "./crypto";
import {emailSchema,resetSchema} from "./validation";
import {limit} from "./throttle";
import {emailAuthEnabled} from "./email-policy";
import {mailConfigured,sendAccountLink} from "./mail";
export async function requestReset(_:string,form:FormData):Promise<string>{
 if(!emailAuthEnabled())return "email_paused";
 const email=emailSchema.safeParse(form.get("email"));
 if(!email.success)return "invalid_login";
 if(!mailConfigured())return "setup_required";
 try{
  await connectDB();await ensureAuthIndexes();
  if(!await limit("reset_request","global",100)||!await limit("reset_request",email.data,3))return "too_many";
  const user=await User.findOne({email:email.data,platformRole:{$ne:"super_admin"},status:"active",verifiedAt:{$type:"date"}}).lean();
  if(user){
   const token=newToken();
   await PasswordReset.findOneAndUpdate({userId:user._id},{$set:{tokenHash:digestToken(token),expiresAt:new Date(Date.now()+1800000)}},{upsert:true,runValidators:true});
   await sendAccountLink(user.email,token,"reset");
  }
  return "reset_sent";
 }catch{return "unavailable";}
}
export async function resetPassword(_:string,form:FormData):Promise<string>{
 if(!emailAuthEnabled())return "email_paused";
 const parsed=resetSchema.safeParse(Object.fromEntries(form));
 if(!parsed.success)return "invalid_reset";
 try{
  const db=await connectDB();await ensureAuthIndexes();
  if(!await limit("reset_submit","global",100))return "too_many";
  const tokenHash=digestToken(parsed.data.token);
  if(!await PasswordReset.exists({tokenHash,expiresAt:{$gt:new Date()}}))return "invalid_token";
  const passwordHash=await hashPassword(parsed.data.password);
  const changed=await db.connection.transaction(async session=>{
   const record=await PasswordReset.findOneAndDelete({tokenHash,expiresAt:{$gt:new Date()}},{session});
   if(!record)return false;
   const updated=await User.updateOne({_id:record.userId,platformRole:{$ne:"super_admin"},status:"active",verifiedAt:{$type:"date"}},{$set:{passwordHash},$inc:{authVersion:1}},{session});
   if(updated.matchedCount!==1)return false;
   await Session.deleteMany({userId:record.userId},{session});
   return true;
  });
  if(!changed)return "invalid_token";
 }catch{return "unavailable";}
 redirect("/login?reset=1");
}
