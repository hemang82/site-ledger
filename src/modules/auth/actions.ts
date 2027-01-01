"use server";
import {redirect} from "next/navigation";
import {connectDB} from "@/lib/db";
import {User,Organization,Membership,Verification,ensureAuthIndexes} from "./models";
import {hashPassword,verifyPassword,digestToken,newToken} from "./crypto";
import {loginSchema,registerSchema,emailSchema} from "./validation";
import {startSession,endSession} from "./session";
import {limit} from "./throttle";
import {mailConfigured,sendVerification} from "./mail";
import {emailAuthEnabled,accountMaySignIn} from "./email-policy";
const dummy="scrypt-v1:"+"0".repeat(32)+":"+"0".repeat(128);
async function issueVerification(userId:string,email:string){
  const raw=newToken();
  await Verification.findOneAndUpdate({userId},{$set:{tokenHash:digestToken(raw),expiresAt:new Date(Date.now()+3600000)}},{upsert:true,runValidators:true});
  await sendVerification(email,raw);
}
export async function register(_:string,form:FormData):Promise<string>{
  const parsed=registerSchema.safeParse(Object.fromEntries(form));
  if(!parsed.success)return "invalid_registration";
  const emailEnabled=emailAuthEnabled();
  if(emailEnabled&&!mailConfigured())return "setup_required";
  const {name,email,password,company}=parsed.data;
  try{
    const db=await connectDB();
    await ensureAuthIndexes();
    if(!await limit("registration","global",100)||!await limit("registration",email,3))return "too_many";
    const existing=await User.findOne({email}).lean();
    if(existing)return emailEnabled?"check_email":"account_exists";
    const passwordHash=await hashPassword(password);
    const raw=emailEnabled?newToken():null;
    await db.connection.transaction(async session=>{
      const [user]=await User.create([{name,email,passwordHash}],{session});
      const [org]=await Organization.create([{name:company,ownerId:user._id}],{session});
      await Membership.create([{organizationId:org._id,userId:user._id,siteAccess:"all"}],{session});
      if(raw)await Verification.create([{userId:user._id,tokenHash:digestToken(raw),expiresAt:new Date(Date.now()+3600000)}],{session});
    });
    if(raw){await sendVerification(email,raw);return "check_email";}
  }catch(error){
    if(typeof error==="object"&&error!==null&&"code" in error&&error.code===11000)return emailEnabled?"check_email":"account_exists";
    return "unavailable";
  }
  redirect("/login?registered=1");
}
export async function resendVerification(_:string,form:FormData):Promise<string>{
  if(!emailAuthEnabled())return "email_paused";
  const parsed=emailSchema.safeParse(form.get("email"));
  if(!parsed.success)return "invalid_login";
  if(!mailConfigured())return "setup_required";
  try{
    await connectDB();await ensureAuthIndexes();
    if(!await limit("resend","global",100)||!await limit("resend",parsed.data,3))return "too_many";
    const user=await User.findOne({email:parsed.data,verifiedAt:null,status:"active"}).lean();
    if(user)await issueVerification(String(user._id),user.email);
    return "check_email";
  }catch{return "unavailable";}
}
export async function verifyEmail(_:string,form:FormData):Promise<string>{
  if(!emailAuthEnabled())return "email_paused";
  const raw=form.get("token");
  const password=form.get("password");
  if(typeof raw!=="string"||! /^[A-Za-z0-9_-]{43}$/.test(raw)||typeof password!=="string"||password.length<1||password.length>128)return "invalid_token";
  try{
    const db=await connectDB();await ensureAuthIndexes();
    if(!await limit("verify","global",300))return "too_many";
    const record=await Verification.findOne({tokenHash:digestToken(raw),expiresAt:{$gt:new Date()}}).lean();
    if(!record||!await limit("verify_account",String(record.userId),8))return "invalid_token";
    const user=await User.findOne({_id:record.userId,status:"active",platformRole:{$ne:"super_admin"}}).select("+passwordHash");
    if(!user||!await verifyPassword(password,user.passwordHash))return "invalid_login";
    const result=await db.connection.transaction(async session=>{
      const verification=await Verification.findOneAndDelete({tokenHash:digestToken(raw),expiresAt:{$gt:new Date()}},{session});
      if(!verification)return false;
      const updated=await User.updateOne({_id:verification.userId,status:"active",passwordHash:user.passwordHash,platformRole:{$ne:"super_admin"}},{$set:{verifiedAt:new Date()}},{session});
      return updated.matchedCount===1;
    });
    if(!result)return "invalid_token";
  }catch{return "unavailable";}
  redirect("/login?verified=1");
}
export async function login(_:string,form:FormData):Promise<string>{
  const parsed=loginSchema.safeParse(Object.fromEntries(form));
  if(!parsed.success)return "invalid_login";
  const {email,password}=parsed.data;
  try{
    await connectDB();await ensureAuthIndexes();
    if(!await limit("login","global",300)||!await limit("login",email,10))return "too_many";
    const user=await User.findOne({email}).select("+passwordHash");
    const valid=await verifyPassword(password,user?.passwordHash??dummy);
    if(!valid||!user||user.platformRole!=="user"||!accountMaySignIn(user,emailAuthEnabled()))return "invalid_login";
    await startSession(String(user._id),user.authVersion??0);
  }catch{return "unavailable";}
  redirect("/workspace");
}
export async function logout(){await endSession();redirect("/login");}
