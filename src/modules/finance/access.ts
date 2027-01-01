import "server-only";
import type {ClientSession} from "mongoose";
import {hasPermission} from "../auth/session";
import {canAccess,type Permission} from "../access/policy";
import {authorizeMaster,MasterError,type TenantContext} from "../masters/access";
import {SubscriptionPeriod} from "../billing/models";
import {ledgerFeatureAllowed,payrollFeatureAllowed} from "./policy";
export function financeAnchor(ctx:TenantContext,siteId?:string){return siteId||(ctx.owner||ctx.membership.siteAccess==="all"?undefined:String(ctx.membership.assignedSiteIds[0]??""));}
export function canListAccounts(ctx:TenantContext){return hasPermission(ctx,"accounts.view",financeAnchor(ctx));}
export function canListLedger(ctx:TenantContext){return canListAccounts(ctx)&&hasPermission(ctx,"ledger.view",financeAnchor(ctx));}
// Payroll balance spans all historical sites, and is intentionally all-site only.
export function canListPayroll(ctx:TenantContext){return hasPermission(ctx,"payroll.view");}
export function canPostPayroll(ctx:TenantContext){return canListPayroll(ctx)&&hasPermission(ctx,"payroll.post")&&hasPermission(ctx,"ledger.post")&&hasPermission(ctx,"ledger.view")&&hasPermission(ctx,"accounts.view");}
export function financeSiteScope(ctx:TenantContext,permission:Permission){
 const all=ctx.owner||ctx.membership.siteAccess==="all";
 return {organizationId:ctx.organization._id,...(!hasPermission(ctx,permission,financeAnchor(ctx))?{siteId:{$in:[]}}:all?{}:{siteId:{$in:ctx.membership.assignedSiteIds}})};
}
export type FinanceActor=Awaited<ReturnType<typeof authorizeMaster>>;
export function actorPermission(auth:FinanceActor,p:Permission,siteId?:string){
 return canAccess({organizationId:String(auth.org._id),targetOrganizationId:String(auth.member.organizationId),owner:auth.owner,active:true,permissions:auth.permissions,siteAccess:auth.member.siteAccess==="all"?"all":"assigned",assignedSiteIds:auth.member.assignedSiteIds.map(String)},p,siteId);
}
export function actorFinance(auth:FinanceActor,p:"ledger.post"|"ledger.reverse",siteId?:string){
 return actorPermission(auth,p,siteId)&&actorPermission(auth,"ledger.view",siteId)&&actorPermission(auth,"accounts.view",siteId);
}
export async function enforceFinanceFeature(orgId:string,session:ClientSession,worker=false){
 const now=new Date(),plan=(await SubscriptionPeriod.findOne({organizationId:orgId,startsAt:{$lte:now},endsAt:{$gt:now}}).session(session).lean())?.plan??null;
 if(!(worker?payrollFeatureAllowed(plan):ledgerFeatureAllowed(plan)))throw new MasterError("finance_feature_unavailable");
}
