"use server";
import {revalidatePath} from "next/cache";
import {connectDB} from "@/lib/db";
import {requireTenant,hasPermission} from "../auth/session";
import {authorizeMaster,MasterError} from "../masters/access";
import {nameKey} from "../masters/policy";
import {indiaToday} from "../billing/read";
import {FinanceAccount,FinanceCategory,LedgerEntry,LedgerPosting,WorkerPayment} from "./models";
import {accountInput,activeInput,categoryInput,entryInput,voidInput} from "./policy";
import {actorPermission,enforceFinanceFeature} from "./access";
import {assertAccountBalances} from "./balances";
import {siteOf,audit,validateSite,checkOld,entryLegs,auditShape,writeFinancialEntry} from "./entry-write";

function refresh(){for(const path of ["/workspace","/workspace/accounts","/workspace/ledger","/workspace/payroll","/workspace/financial-categories","/workspace/workers","/workspace/attendance"])revalidatePath(path);}
function errorCode(e:unknown){if(e instanceof MasterError)return e.message;if(typeof e==="object"&&e!==null&&"code" in e&&e.code===11000)return "finance_duplicate";return "finance_error";}
export async function saveAccount(_:string,form:FormData):Promise<string>{
 const ctx=await requireTenant(),parsed=accountInput.safeParse(Object.fromEntries(form));
 if(!parsed.success)return "finance_invalid";
 const p=parsed.data,site=siteOf(p.siteId);
 if(String(ctx.organization._id)!==p.organizationId||!hasPermission(ctx,"accounts.manage",site)||!hasPermission(ctx,"accounts.view",site))return "no_access";
 if(p.openingDate>indiaToday())return "finance_invalid_date";
 try{
  const db=await connectDB();await db.connection.transaction(async session=>{
   const auth=await authorizeMaster(ctx,session,"accounts.manage",site,"accounts.view");
   await enforceFinanceFeature(p.organizationId,session);
   await validateSite(p.organizationId,site,session);
   const existing=p.recordId?await FinanceAccount.findOne({_id:p.recordId,organizationId:p.organizationId,revision:p.revision}).session(session):null;
   if(p.recordId&&!existing||!p.recordId&&p.revision!==0)throw new MasterError("finance_conflict");
   if(existing){
    const old=siteOf(existing.siteId);
    if(!actorPermission(auth,"accounts.manage",old)||!actorPermission(auth,"accounts.view",old))throw new MasterError("no_access");
    if((existing.openingBalancePaise!==p.openingBalance||existing.openingDate!==p.openingDate||old!==site||existing.type!==p.type)&&await LedgerPosting.exists({organizationId:p.organizationId,accountId:existing._id}).session(session))throw new MasterError("finance_opening_locked");
   }
   const values={name:p.name,nameKey:nameKey(p.name),type:p.type,last4:p.last4,ifsc:p.ifsc,openingBalancePaise:p.openingBalance,openingDate:p.openingDate,siteId:p.siteId||null,updatedBy:ctx.user._id,revision:p.revision+1};
   const account=existing??new FinanceAccount({...values,organizationId:p.organizationId,createdBy:ctx.user._id});
   account.set(values);await account.save({session});
   await audit(ctx,session,existing?"finance.account.update":"finance.account.create",account._id,{revision:account.revision,siteId:p.siteId||null});
  });
 }catch(e){return errorCode(e);}refresh();return "finance_account_saved";
}
export async function setAccountActive(_:string,form:FormData):Promise<string>{
 const ctx=await requireTenant(),parsed=activeInput.safeParse(Object.fromEntries(form));if(!parsed.success)return "finance_invalid";const p=parsed.data;
 if(String(ctx.organization._id)!==p.organizationId)return "no_access";
 try{const db=await connectDB();await db.connection.transaction(async session=>{
  const existing=await FinanceAccount.findOne({_id:p.recordId,organizationId:p.organizationId,revision:p.revision,active:!p.active}).session(session);
  if(!existing)throw new MasterError("finance_conflict");
  await authorizeMaster(ctx,session,"accounts.manage",siteOf(existing.siteId),"accounts.view");
  if(p.active)await enforceFinanceFeature(p.organizationId,session);
  existing.active=p.active;existing.revision++;existing.updatedBy=ctx.user._id;await existing.save({session});
  await audit(ctx,session,"finance.account."+ (p.active?"activate":"deactivate"),existing._id,{revision:existing.revision});
 });}catch(e){return errorCode(e);}refresh();return "finance_account_saved";
}
export async function saveFinanceCategory(_:string,form:FormData):Promise<string>{
 const ctx=await requireTenant(),parsed=categoryInput.safeParse(Object.fromEntries(form));if(!parsed.success)return "finance_invalid";const p=parsed.data;
 if(String(ctx.organization._id)!==p.organizationId||!hasPermission(ctx,"ledger.view")||!hasPermission(ctx,"ledger.post"))return "no_access";
 try{const db=await connectDB();await db.connection.transaction(async session=>{
  await authorizeMaster(ctx,session,"ledger.post",undefined,"ledger.view");await enforceFinanceFeature(p.organizationId,session);
  const old=p.recordId?await FinanceCategory.findOne({_id:p.recordId,organizationId:p.organizationId,revision:p.revision,active:true}).session(session):null;
  if(p.recordId&&!old||!p.recordId&&p.revision!==0||old&&p.kind!==old.kind)throw new MasterError("finance_conflict");
  const category=old??new FinanceCategory({organizationId:p.organizationId,kind:p.kind,createdBy:ctx.user._id});
  category.set({name:p.name,nameKey:nameKey(p.name),revision:p.revision+1,updatedBy:ctx.user._id});await category.save({session});
  await audit(ctx,session,"finance.category.save",category._id,{revision:category.revision});
 });}catch(e){return errorCode(e);}refresh();return "finance_category_saved";
}
export async function setCategoryActive(_:string,form:FormData):Promise<string>{
 const ctx=await requireTenant(),parsed=activeInput.safeParse(Object.fromEntries(form));if(!parsed.success)return "finance_invalid";const p=parsed.data;
 if(String(ctx.organization._id)!==p.organizationId)return "no_access";
 try{const db=await connectDB();await db.connection.transaction(async session=>{
  await authorizeMaster(ctx,session,"ledger.post",undefined,"ledger.view");if(p.active)await enforceFinanceFeature(p.organizationId,session);
  const c=await FinanceCategory.findOne({_id:p.recordId,organizationId:p.organizationId,revision:p.revision,active:!p.active}).session(session);
  if(!c)throw new MasterError("finance_conflict");
  c.active=p.active;c.revision++;c.updatedBy=ctx.user._id;await c.save({session});await audit(ctx,session,"finance.category.status",c._id,{active:p.active,revision:c.revision});
 });}catch(e){return errorCode(e);}refresh();return "finance_category_saved";
}
export async function saveFinancialEntry(_:string,form:FormData):Promise<string>{
 const ctx=await requireTenant(),parsed=entryInput.safeParse(Object.fromEntries(form));if(!parsed.success)return "finance_invalid";const p=parsed.data,site=siteOf(p.siteId);
 if(String(ctx.organization._id)!==p.organizationId||!hasPermission(ctx,"ledger.view",site)||!hasPermission(ctx,"ledger.post",site)||!hasPermission(ctx,"accounts.view",site))return "no_access";
 if(p.date>indiaToday())return "finance_invalid_date";
 try{const db=await connectDB();await db.connection.transaction(async session=>{
  const auth=await authorizeMaster(ctx,session,"ledger.post",site,"ledger.view");
  await writeFinancialEntry(ctx,auth,p,session);
 });}catch(e){const code=errorCode(e);if(code==="finance_already_saved")refresh();return code;}refresh();return "finance_entry_saved";
}
export async function voidFinancialEntry(_:string,form:FormData):Promise<string>{
 const ctx=await requireTenant(),parsed=voidInput.safeParse(Object.fromEntries(form));if(!parsed.success)return "finance_invalid";const p=parsed.data;
 if(String(ctx.organization._id)!==p.organizationId)return "no_access";
 try{const db=await connectDB();await db.connection.transaction(async session=>{
  const entry=await LedgerEntry.findOne({_id:p.recordId,organizationId:p.organizationId,revision:p.revision,status:"posted"}).session(session);
  if(!entry)throw new MasterError("finance_conflict");
  const auth=await authorizeMaster(ctx,session,"ledger.reverse",siteOf(entry.siteId),"ledger.view");
  await checkOld(auth,entry,"ledger.reverse",session);
  const prior=auditShape(entry),legs=entryLegs(entry);
  const pay=entry.workerPaymentId?await WorkerPayment.findOne({_id:entry.workerPaymentId,organizationId:p.organizationId,ledgerEntryId:entry._id,revision:entry.revision,status:"posted"}).session(session):null;
  if(entry.source==="worker"&&!pay)throw new MasterError("finance_conflict");
  entry.status="void";entry.voidReason=p.reason;entry.revision++;entry.updatedBy=ctx.user._id;await entry.save({session});
  if(pay){pay.status="void";pay.voidReason=p.reason;pay.revision=entry.revision;pay.updatedBy=ctx.user._id;await pay.save({session});}
  await LedgerPosting.insertMany(legs.map((l,ordinal)=>({...l,signedPaise:-l.signedPaise,organizationId:p.organizationId,entryId:entry._id,revision:entry.revision,ordinal,effectiveDate:entry.date,operation:"reverse" as const,createdBy:ctx.user._id})),{session,ordered:true});
  await assertAccountBalances(p.organizationId,legs.map(l=>l.accountId),session);
  await audit(ctx,session,"finance.entry.void",entry._id,{before:prior,after:auditShape(entry),source:entry.source,workerPaymentId:entry.workerPaymentId??null});
 });}catch(e){return errorCode(e);}refresh();return "finance_entry_voided";
}
