import "server-only";
import type {ClientSession,Types} from "mongoose";
import {Organization,Membership,Role} from "../auth/models";
import {canAccess,type Permission} from "../access/policy";
import {hasPermission,requireTenant} from "../auth/session";
import {SubscriptionPeriod} from "../billing/models";
import {Site} from "./models";
import {memberActivationAllowed,siteCreateAllowed} from "./policy";
export type TenantContext=Awaited<ReturnType<typeof requireTenant>>;
export class MasterError extends Error{}
export function canListSites(ctx:TenantContext){
 return hasPermission(ctx,"sites.view",ctx.membership.siteAccess==="assigned"?String(ctx.membership.assignedSiteIds[0]??""):undefined);
}
export function siteScope(ctx:TenantContext){
 const unrestricted=ctx.owner||ctx.membership.siteAccess==="all";
 if(!canListSites(ctx))return {organizationId:ctx.organization._id,_id:{$in:[]}};
 return {organizationId:ctx.organization._id,...(!unrestricted?{_id:{$in:ctx.membership.assignedSiteIds}}:{})};
}
export async function lockMasterOrg(orgId:Types.ObjectId|string,session:ClientSession){
 const org=await Organization.findOneAndUpdate({_id:orgId,status:{$in:["active","pending"]}},{$inc:{masterRevision:1}},{session,new:true});
 if(!org)throw new MasterError("no_access");
 return org;
}
export async function authorizeMaster(ctx:TenantContext,session:ClientSession,permission:Permission,siteId?:string,also?:Permission){
 const org=await lockMasterOrg(ctx.organization._id,session);
 const member=await Membership.findOne({organizationId:org._id,userId:ctx.user._id,status:"active"}).session(session);
 if(!member)throw new MasterError("no_access");
 const owner=String(org.ownerId)===String(ctx.user._id);
 const role=member.roleId?await Role.findOne({_id:member.roleId,organizationId:org._id,active:true}).session(session):null;
 const can=(p:Permission)=>canAccess({organizationId:String(org._id),targetOrganizationId:String(member.organizationId),owner,active:true,permissions:role?.permissions??[],siteAccess:member.siteAccess==="all"?"all":"assigned",assignedSiteIds:member.assignedSiteIds.map(String)},p,siteId);
 if(!can(permission)||(also&&!can(also)))throw new MasterError("no_access");
 return {org,owner,member,permissions:role?.permissions??[]};
}
async function currentPlan(orgId:Types.ObjectId|string,session:ClientSession){
 const now=new Date();
 return (await SubscriptionPeriod.findOne({organizationId:orgId,startsAt:{$lte:now},endsAt:{$gt:now}}).session(session).lean())?.plan??null;
}
export async function enforceSiteCapacity(orgId:Types.ObjectId|string,session:ClientSession){
 const plan=await currentPlan(orgId,session);
 const result=siteCreateAllowed(plan,await Site.countDocuments({organizationId:orgId,archived:false}).session(session));
 if(result)throw new MasterError(result);
}
export async function enforceMemberCapacity(orgId:Types.ObjectId|string,session:ClientSession){
 const plan=await currentPlan(orgId,session);
 if(!memberActivationAllowed(plan,await Membership.countDocuments({organizationId:orgId,status:"active"}).session(session)))throw new MasterError("user_limit_reached");
}
