import "server-only";
import {cookies} from "next/headers";
import {redirect} from "next/navigation";
import {connectDB} from "@/lib/db";
import {Session,User,Membership,Organization,Role} from "./models";
import {digestToken,newToken} from "./crypto";
import {canAccess,type Permission} from "../access/policy";
const COOKIE="siteledger_session";
const maxAge=60*60*24*7;
export async function startSession(userId:string) {
  const raw=newToken();
  await Session.create({userId,tokenHash:digestToken(raw),expiresAt:new Date(Date.now()+maxAge*1000)});
  (await cookies()).set(COOKIE,raw,{httpOnly:true,secure:process.env.NODE_ENV==="production",sameSite:"lax",path:"/",maxAge});
}
export async function endSession(){
  const jar=await cookies();
  const raw=jar.get(COOKIE)?.value;
  if(raw){await connectDB();await Session.deleteOne({tokenHash:digestToken(raw)});}
  jar.delete(COOKIE);
}
export async function getViewer(){
  const token=(await cookies()).get(COOKIE)?.value;
  if(!token || !/^[A-Za-z0-9_-]{43}$/.test(token))return null;
  await connectDB();
  const session=await Session.findOne({tokenHash:digestToken(token),expiresAt:{$gt:new Date()}}).lean();
  if(!session)return null;
  const user=await User.findOne({_id:session.userId,status:"active",verifiedAt:{$type:"date"}}).lean();
  return user ?? null;
}
export async function requireTenant(organizationId?:string){
  const user=await getViewer();
  if(!user) redirect("/login");
  const query={userId:user._id,status:"active" as const,...(organizationId?{organizationId}:{})};
  const membership=await Membership.findOne(query).sort({createdAt:1}).lean();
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
