import "server-only";
import type {ClientSession} from "mongoose";
import {hasPermission} from "../auth/session";
import {canAccess,type Permission} from "../access/policy";
import {authorizeMaster,MasterError,type TenantContext} from "../masters/access";
import {SubscriptionPeriod} from "../billing/models";
import {ledgerFeatureAllowed,payrollFeatureAllowed} from "./policy";
// Bank accounts are shared company resources, never site-specific permissions.
export function canListAccounts(ctx:TenantContext){return hasPermission(ctx,"accounts.view");}
export function canListLedger(ctx:TenantContext){return canListAccounts(ctx)&&hasPermission(ctx,"ledger.view");}
export function canListPayroll(ctx:TenantContext){return hasPermission(ctx,"payroll.view");}
export function canPostPayroll(ctx:TenantContext){return canListPayroll(ctx)&&hasPermission(ctx,"payroll.post")&&hasPermission(ctx,"ledger.post")&&hasPermission(ctx,"ledger.view")&&hasPermission(ctx,"accounts.view");}
export function financeCompanyScope(ctx:TenantContext,permission:Permission){
 return {organizationId:ctx.organization._id,...(!hasPermission(ctx,permission)?{_id:{$in:[]}}:{})};
}
export type FinanceActor=Awaited<ReturnType<typeof authorizeMaster>>;
export function actorPermission(auth:FinanceActor,p:Permission,siteId?:string){
 return canAccess({organizationId:String(auth.org._id),targetOrganizationId:String(auth.member.organizationId),owner:auth.owner,active:true,permissions:auth.permissions,siteAccess:auth.member.siteAccess==="all"?"all":"assigned",assignedSiteIds:auth.member.assignedSiteIds.map(String)},p,siteId);
}
export function actorFinance(auth:FinanceActor,p:"ledger.post"|"ledger.reverse"){
 return actorPermission(auth,p)&&actorPermission(auth,"ledger.view")&&actorPermission(auth,"accounts.view");
}
export async function enforceFinanceFeature(orgId:string,session:ClientSession,worker=false){
 const now=new Date(),plan=(await SubscriptionPeriod.findOne({organizationId:orgId,startsAt:{$lte:now},endsAt:{$gt:now}}).session(session).lean())?.plan??null;
 if(!(worker?payrollFeatureAllowed(plan):ledgerFeatureAllowed(plan)))throw new MasterError("finance_feature_unavailable");
}
