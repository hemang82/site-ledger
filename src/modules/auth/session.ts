import "server-only";
import {cookies} from "next/headers";
import {redirect} from "next/navigation";
import {connectDB} from "@/lib/db";
import {Session,User,Membership,Organization,Role} from "./models";
import {digestToken,newToken} from "./crypto";
import {emailAuthEnabled,accountMaySignIn} from "./email-policy";
import {canAccess,type Permission} from "../access/policy";
const COOKIE="siteledger_session";
export const TENANT_COOKIE="siteledger_org";
const maxAge=60*60*24*7;
export async function startSession(userId:string,authVersion=0,adminMfa=false) {
  const lifetime=adminMfa?60*60*8:maxAge;
  const jar=await cookies();
  const old=jar.get(COOKIE)?.value;
  if(old)await Session.deleteOne({tokenHash:digestToken(old)});
  jar.delete(TENANT_COOKIE);
  const raw=newToken();
  await Session.create({userId,authVersion,adminMfa,tokenHash:digestToken(raw),expiresAt:new Date(Date.now()+lifetime*1000)});
  (await cookies()).set(COOKIE,raw,{httpOnly:true,secure:process.env.NODE_ENV==="production",sameSite:"lax",path:"/",maxAge:lifetime});
}
export async function endSession(){
  const jar=await cookies();
  const raw=jar.get(COOKIE)?.value;
  if(raw){await connectDB();await Session.deleteOne({tokenHash:digestToken(raw)});}
  jar.delete(COOKIE);
  jar.delete(TENANT_COOKIE);
}
export async function getViewer(){
  const token=(await cookies()).get(COOKIE)?.value;
  if(!token || !/^[A-Za-z0-9_-]{43}$/.test(token))return null;
  await connectDB();
  const session=await Session.findOne({tokenHash:digestToken(token),expiresAt:{$gt:new Date()}}).lean();
  if(!session)return null;
  const user=await User.findOne({_id:session.userId,status:"active"}).lean();
  return user&&accountMaySignIn(user,emailAuthEnabled())&&(user.authVersion??0)===(session.authVersion??0)&&(user.platformRole!=="super_admin"||session.adminMfa===true)?user:null;
}
export async function requireTenant(organizationId?:string){
  const user=await getViewer();
  if(!user) redirect("/login");
  if(user.platformRole==="super_admin")redirect("/admin");
  const preferred=organizationId??(await cookies()).get(TENANT_COOKIE)?.value;
  const criteria={userId:user._id,status:"active" as const};
  const eligible=await Organization.find({status:{$in:["active","pending"]},_id:{$in:await Membership.distinct("organizationId",criteria)}}).select("_id").lean();
  const ids=eligible.map(o=>o._id);
  const requested=preferred&&/^[a-f0-9]{24}$/i.test(preferred)?ids.find(id=>String(id)===preferred):undefined;
  if(organizationId&&!requested)redirect("/no-access");
  const membership=await Membership.findOne({...criteria,organizationId:requested??{$in:ids}}).sort({createdAt:1}).lean();
  if(!membership)redirect("/no-access");
  const organization=await Organization.findOne({_id:membership.organizationId,status:{$in:["active","pending"]}}).lean();
  if(!organization)redirect("/no-access");
  const owner=String(organization.ownerId)===String(user._id);
  const role=membership.roleId?await Role.findOne({_id:membership.roleId,organizationId:organization._id,active:true}).lean():null;
  return {user,organization,membership,owner,permissions:role?.permissions??[]};
}
export function hasPermission(ctx:Awaited<ReturnType<typeof requireTenant>>,permission:Permission,siteId?:string){
  return canAccess({organizationId:String(ctx.organization._id),targetOrganizationId:String(ctx.membership.organizationId),active:true,owner:ctx.owner,permissions:ctx.permissions,siteAccess:ctx.membership.siteAccess==="all"?"all":"assigned",assignedSiteIds:ctx.membership.assignedSiteIds.map(String)},permission,siteId);
}

export async function listWorkspaces(userId:string){
 const memberships=await Membership.find({userId,status:"active"}).select("organizationId").lean();
 return Organization.find({_id:{$in:memberships.map(m=>m.organizationId)},status:{$in:["active","pending"]}}).select("name").sort({name:1}).lean();
}
