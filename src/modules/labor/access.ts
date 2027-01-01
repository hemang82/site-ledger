import "server-only";
import type {ClientSession,Types} from "mongoose";
import {hasPermission} from "../auth/session";
import {MasterError,type TenantContext} from "../masters/access";
import {SubscriptionPeriod} from "../billing/models";
import {workerFeatureAllowed} from "./policy";
export function canListWorkers(ctx:TenantContext){
 return hasPermission(ctx,"workers.view",ctx.membership.siteAccess==="assigned"?String(ctx.membership.assignedSiteIds[0]??""):undefined);
}
export function workerScope(ctx:TenantContext){
 return {organizationId:ctx.organization._id,...(!canListWorkers(ctx)?{siteId:{$in:[]}}:ctx.owner||ctx.membership.siteAccess==="all"?{}:{siteId:{$in:ctx.membership.assignedSiteIds}})};
}
export function workerSiteScope(ctx:TenantContext){
 return {organizationId:ctx.organization._id,...(!canListWorkers(ctx)?{_id:{$in:[]}}:ctx.owner||ctx.membership.siteAccess==="all"?{}:{_id:{$in:ctx.membership.assignedSiteIds}})};
}
export async function enforceWorkerFeature(orgId:Types.ObjectId|string,session:ClientSession){
 const now=new Date();
 const plan=(await SubscriptionPeriod.findOne({organizationId:orgId,startsAt:{$lte:now},endsAt:{$gt:now}}).session(session).lean())?.plan??null;
 if(!workerFeatureAllowed(plan))throw new MasterError("worker_feature_unavailable");
}
