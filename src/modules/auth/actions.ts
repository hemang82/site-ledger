"use server";
import {redirect} from "next/navigation";
import {connectDB} from "@/lib/db";
import {User,Organization,Membership,Verification,Throttle,ensureAuthIndexes} from "./models";
import {hashPassword,verifyPassword,digestToken,newToken} from "./crypto";
import {loginSchema,registerSchema,emailSchema} from "./validation";
import {startSession,endSession} from "./session";
import {mailConfigured,sendVerification} from "./mail";
const dummy="scrypt-v1:"+"0".repeat(32)+":"+"0".repeat(128);
async function limit(scope:string,identifier:string,max:number){
  const window=Math.floor(Date.now()/300000);
  const id=digestToken(scope+":"+identifier+":"+window);
  const entry=await Throttle.findOneAndUpdate({_id:id},{$inc:{count:1},$setOnInsert:{expiresAt:new Date((window+2)*300000)}},{upsert:true,new:true});
  return entry.count<=max;
}
async function issueVerification(userId:string,email:string){
  const raw=newToken();
  await Verification.findOneAndUpdate({userId},{$set:{tokenHash:digestToken(raw),expiresAt:new Date(Date.now()+3600000)}},{upsert:true});
  await sendVerification(email,raw);
}
export async function register(_:string,form:FormData):Promise<string>{
  const parsed=registerSchema.safeParse(Object.fromEntries(form));
  if(!parsed.success)return "invalid_registration";
  if(!mailConfigured())return "setup_required";
  const {name,email,password,company}=parsed.data;
  try{
    const db=await connectDB();
    await ensureAuthIndexes();
    if(!await limit("registration","global",100)||!await limit("registration",email,3))return "too_many";
    const existing=await User.findOne({email}).lean();
    if(existing)return "check_email";
    const passwordHash=await hashPassword(password);
    const userId=await db.connection.transaction(async session=>{
      const [user]=await User.create([{name,email,passwordHash}],{session});
      const [org]=await Organization.create([{name:company,ownerId:user._id}],{session});
      await Membership.create([{organizationId:org._id,userId:user._id,siteAccess:"all"}],{session});
      return String(user._id);
    });
    await issueVerification(userId,email);
    return "check_email";
  }catch(error){
    if(typeof error==="object"&&error!==null&&"code" in error&&error.code===11000)return "check_email";
    return "unavailable";
  }
}
export async function resendVerification(_:string,form:FormData):Promise<string>{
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
  const raw=form.get("token");
  if(typeof raw!=="string"||! /^[A-Za-z0-9_-]{43}$/.test(raw))return "invalid_token";
  try{
    const db=await connectDB();await ensureAuthIndexes();
    if(!await limit("verify","global",300))return "too_many";
    const result=await db.connection.transaction(async session=>{
      const verification=await Verification.findOneAndDelete({tokenHash:digestToken(raw),expiresAt:{$gt:new Date()}},{session});
      if(!verification)return false;
      const updated=await User.updateOne({_id:verification.userId,status:"active"},{$set:{verifiedAt:new Date()}},{session});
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
    if(!valid||!user||!user.verifiedAt||user.status!=="active")return "invalid_login";
    await startSession(String(user._id));
  }catch{return "unavailable";}
  redirect("/workspace");
}
export async function logout(){await endSession();redirect("/login");}
