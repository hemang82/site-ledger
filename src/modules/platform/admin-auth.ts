"use server";
import {z} from "zod";
import {redirect} from "next/navigation";
import {connectDB} from "@/lib/db";
import {User,ensureAuthIndexes} from "@/modules/auth/models";
import {loginSchema} from "@/modules/auth/validation";
import {verifyPassword} from "@/modules/auth/crypto";
import {limit} from "@/modules/auth/throttle";
import {startSession} from "@/modules/auth/session";
import {decodeBase32,decryptMfaSecret,matchingTotpStep,mfaKey} from "./mfa";
const dummy="scrypt-v1:"+"0".repeat(32)+":"+"0".repeat(128);
export async function adminLogin(_:string,form:FormData):Promise<string>{
 const input=loginSchema.extend({code:z.string().regex(/^\d{6}$/)}).safeParse(Object.fromEntries(form));
 if(!input.success)return "invalid_login";
 try{
  await connectDB();await ensureAuthIndexes();
  if(!await limit("admin_login","global",60)||!await limit("admin_login",input.data.email,5))return "too_many";
  const user=await User.findOne({email:input.data.email,platformRole:"super_admin"}).select("+passwordHash +adminMfaSecret +adminLastTotpStep");
  const valid=await verifyPassword(input.data.password,user?.passwordHash??dummy);
  if(!valid||!user||!user.verifiedAt||user.status!=="active"||!user.adminMfaSecret)return "invalid_login";
  const raw=decryptMfaSecret(user.adminMfaSecret,mfaKey(process.env.ADMIN_MFA_ENCRYPTION_KEY));
  const step=matchingTotpStep(decodeBase32(raw),input.data.code);
  if(step===null)return "invalid_login";
  // The database compare-and-set prevents reuse of the same accepted time step.
  const updated=await User.updateOne({_id:user._id,platformRole:"super_admin",status:"active",
    $and:[{$or:[{adminLastTotpStep:{$lt:step}},{adminLastTotpStep:{$exists:false}}]},{$or:[{authVersion:user.authVersion??0},...(user.authVersion?[]:[{authVersion:{$exists:false}}])]}]
  },{$set:{adminLastTotpStep:step}});
  if(updated.modifiedCount!==1)return "invalid_login";
  await startSession(String(user._id),user.authVersion??0,true);
 }catch{return "unavailable";}
 redirect("/admin");
}
