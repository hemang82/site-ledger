import "server-only";
import type {ClientSession,Types} from "mongoose";
import {hasPermission} from "../auth/session";
import {canAccess,type Permission} from "../access/policy";
import {MasterError,type TenantContext,authorizeMaster} from "../masters/access";
import {SubscriptionPeriod} from "../billing/models";
import {attendanceFeatureAllowed} from "./policy";
export function canListAttendance(ctx:TenantContext){
 return hasPermission(ctx,"attendance.view",ctx.owner||ctx.membership.siteAccess==="all"?undefined:String(ctx.membership.assignedSiteIds[0]??""));
}
export function attendanceSiteScope(ctx:TenantContext){
 return {organizationId:ctx.organization._id,...(!canListAttendance(ctx)?{_id:{$in:[]}}:ctx.owner||ctx.membership.siteAccess==="all"?{}:{_id:{$in:ctx.membership.assignedSiteIds}})};
}
export function attendanceScope(ctx:TenantContext){
 return {organizationId:ctx.organization._id,...(!canListAttendance(ctx)?{siteId:{$in:[]}}:ctx.owner||ctx.membership.siteAccess==="all"?{}:{siteId:{$in:ctx.membership.assignedSiteIds}})};
}
export function attendanceAnchor(ctx:TenantContext,siteId?:string){return siteId||(ctx.owner||ctx.membership.siteAccess==="all"?undefined:String(ctx.membership.assignedSiteIds[0]??""));}
export function canViewAttendanceReport(ctx:TenantContext,siteId?:string){
 return canListAttendance(ctx)&&hasPermission(ctx,"attendance.view",attendanceAnchor(ctx,siteId))&&hasPermission(ctx,"reports.view",attendanceAnchor(ctx,siteId));
}
export function canExportAttendanceReport(ctx:TenantContext,siteId?:string){
 return canViewAttendanceReport(ctx,siteId)&&hasPermission(ctx,"reports.export",attendanceAnchor(ctx,siteId));
}
export function actorCan(auth:Awaited<ReturnType<typeof authorizeMaster>>,permission:Permission,siteId:string){
 const access={organizationId:String(auth.org._id),targetOrganizationId:String(auth.member.organizationId),owner:auth.owner,active:true,permissions:auth.permissions,siteAccess:auth.member.siteAccess==="all"?"all" as const:"assigned" as const,assignedSiteIds:auth.member.assignedSiteIds.map(String)};
 return canAccess(access,permission,siteId)&&canAccess(access,"attendance.view",siteId);
}
export async function enforceAttendanceFeature(orgId:Types.ObjectId|string,session:ClientSession){
 const now=new Date();
 const plan=(await SubscriptionPeriod.findOne({organizationId:orgId,startsAt:{$lte:now},endsAt:{$gt:now}}).session(session).lean())?.plan??null;
 if(!attendanceFeatureAllowed(plan))throw new MasterError("attendance_feature_unavailable");
}
