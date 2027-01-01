"use server";
import {revalidatePath} from "next/cache";
import {Types,type ClientSession} from "mongoose";
import {connectDB} from "@/lib/db";
import {Audit} from "../auth/models";
import {requireTenant,hasPermission} from "../auth/session";
import {authorizeMaster,MasterError,type TenantContext} from "../masters/access";
import {Site} from "../masters/models";
import {nameKey} from "../masters/policy";
import {Worker} from "../labor/models";
import {indiaToday} from "../billing/read";
import {FinanceAccount,FinanceCategory,LedgerEntry,LedgerPosting,WorkerPayment} from "./models";
import {accountInput,activeInput,categoryInput,entryInput,voidInput,movementLegs} from "./policy";
import {actorPermission,actorFinance,enforceFinanceFeature,type FinanceActor} from "./access";
import {assertAccountBalances} from "./balances";

function refresh(){for(const path of ["/workspace","/workspace/accounts","/workspace/ledger","/workspace/payroll","/workspace/financial-categories","/workspace/workers","/workspace/attendance"])revalidatePath(path);}
function errorCode(e:unknown){if(e instanceof MasterError)return e.message;if(typeof e==="object"&&e!==null&&"code" in e&&e.code===11000)return "finance_duplicate";return "finance_error";}
const siteOf=(id:unknown)=>id?String(id):undefined;
async function audit(ctx:TenantContext,session:ClientSession,action:string,id:Types.ObjectId,details:object){await Audit.create([{organizationId:ctx.organization._id,actorId:ctx.user._id,action,entityId:id,details}],{session});}
async function validateSite(org:string,siteId:string|undefined,session:ClientSession){
 if(siteId&&!await Site.exists({_id:siteId,organizationId:org}).session(session))throw new MasterError("finance_site_unavailable");
}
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
type EntryDoc=InstanceType<typeof LedgerEntry>;
async function checkAccount(auth:FinanceActor,org:string,id:string,permission:"ledger.post"|"ledger.reverse",session:ClientSession){
 const account=await FinanceAccount.findOne({_id:id,organizationId:org}).session(session);
 if(!account)throw new MasterError("finance_account_unavailable");
 if(!actorFinance(auth,permission,siteOf(account.siteId)))throw new MasterError("no_access");
 return account;
}
async function checkOld(auth:FinanceActor,entry:EntryDoc,permission:"ledger.post"|"ledger.reverse",session:ClientSession){
 if(!actorFinance(auth,permission,siteOf(entry.siteId)))throw new MasterError("no_access");
 await checkAccount(auth,String(entry.organizationId),String(entry.accountId),permission,session);
 if(entry.toAccountId)await checkAccount(auth,String(entry.organizationId),String(entry.toAccountId),permission,session);
 if(entry.source==="worker"&&(!actorPermission(auth,"payroll.view")||!actorPermission(auth,"payroll.post")))throw new MasterError("no_access");
}
function entryLegs(e:EntryDoc){return movementLegs({kind:e.kind,accountId:String(e.accountId),toAccountId:e.toAccountId?String(e.toAccountId):null,amountPaise:e.amountPaise});}
function auditShape(e:EntryDoc){return {kind:e.kind,revision:e.revision,date:e.date,amountPaise:e.amountPaise,accountId:String(e.accountId),toAccountId:e.toAccountId?String(e.toAccountId):null,siteId:e.siteId?String(e.siteId):null,category:e.categoryCode,customCategoryId:e.customCategoryId?String(e.customCategoryId):null,status:e.status};}
export async function saveFinancialEntry(_:string,form:FormData):Promise<string>{
 const ctx=await requireTenant(),parsed=entryInput.safeParse(Object.fromEntries(form));if(!parsed.success)return "finance_invalid";const p=parsed.data,site=siteOf(p.siteId);
 if(String(ctx.organization._id)!==p.organizationId||!hasPermission(ctx,"ledger.view",site)||!hasPermission(ctx,"ledger.post",site)||!hasPermission(ctx,"accounts.view",site))return "no_access";
 if(p.date>indiaToday())return "finance_invalid_date";
 try{const db=await connectDB();await db.connection.transaction(async session=>{
  const auth=await authorizeMaster(ctx,session,"ledger.post",site,"ledger.view");
  if(!actorFinance(auth,"ledger.post",site))throw new MasterError("no_access");
  await enforceFinanceFeature(p.organizationId,session,p.source==="worker");
  const old=p.recordId?await LedgerEntry.findOne({_id:p.recordId,organizationId:p.organizationId,status:"posted",revision:p.revision}).session(session):null;
  if(p.recordId&&!old||!p.recordId&&p.revision!==0)throw new MasterError("finance_conflict");
  if(old){await checkOld(auth,old,"ledger.post",session);if(old.creationKey!==p.creationKey||old.source!==p.source)throw new MasterError("finance_conflict");}
  else if(await LedgerEntry.exists({organizationId:p.organizationId,creationKey:p.creationKey}).session(session))throw new MasterError("finance_already_saved");
  await validateSite(p.organizationId,site,session);
  const from=await checkAccount(auth,p.organizationId,p.accountId,"ledger.post",session),to=p.toAccountId?await checkAccount(auth,p.organizationId,p.toAccountId,"ledger.post",session):null;
  // Inactive accounts are only available when retaining an original leg on a correction.
  if(!from.active&&String(old?.accountId??"")!==p.accountId||to&&!to.active&&String(old?.toAccountId??"")!==p.toAccountId)throw new MasterError("finance_account_unavailable");
  if(p.date<from.openingDate||to&&p.date<to.openingDate)throw new MasterError("finance_before_opening");
  const fromSite=siteOf(from.siteId),toSite=siteOf(to?.siteId);
  if(p.kind!=="transfer"&&fromSite&&site!==fromSite)throw new MasterError("finance_account_site");
  if(p.kind==="transfer"){
   if(fromSite!==toSite){if(site||!actorFinance(auth,"ledger.post"))throw new MasterError("finance_transfer_scope");}
   else if(fromSite&&site!==fromSite)throw new MasterError("finance_account_site");
  }
  let customCategoryId:string|null=null,categoryCode=p.category;
  if(p.category&&/^[a-f0-9]{24}$/.test(p.category)){
   if(p.kind==="transfer")throw new MasterError("finance_invalid");
   const c=await FinanceCategory.findOne({_id:p.category,organizationId:p.organizationId,kind:p.kind}).session(session);
   if(!c||!c.active&&String(old?.customCategoryId??"")!==p.category)throw new MasterError("finance_category_unavailable");
   customCategoryId=p.category;categoryCode="custom";
  }
  let pay=old?.workerPaymentId?await WorkerPayment.findOne({_id:old.workerPaymentId,ledgerEntryId:old._id,organizationId:p.organizationId,revision:old.revision,status:"posted"}).session(session):null;
  let workerName=p.party;
  if(p.source==="worker"){
   if(!actorPermission(auth,"payroll.view")||!actorPermission(auth,"payroll.post"))throw new MasterError("no_access");
   if(old&&(!pay||String(pay.workerId)!==p.workerId))throw new MasterError("finance_conflict");
   const worker=await Worker.findOne({_id:p.workerId,organizationId:p.organizationId}).session(session);
   if(!worker||p.date<worker.joinedOn)throw new MasterError("finance_worker_unavailable");
   workerName=pay?.workerNameSnapshot??worker.name;
  }
  const previous=old?auditShape(old):null,priorLegs=old?entryLegs(old):[],oldDate=old?.date;
  const entry=old??new LedgerEntry({organizationId:p.organizationId,creationKey:p.creationKey,source:p.source,createdBy:ctx.user._id});
  if(p.source==="worker"&&!pay)pay=new WorkerPayment({organizationId:p.organizationId,ledgerEntryId:entry._id,workerId:p.workerId,workerNameSnapshot:workerName,createdBy:ctx.user._id});
  entry.set({kind:p.kind,date:p.date,amountPaise:p.amount,accountId:p.accountId,toAccountId:p.toAccountId||null,siteId:p.siteId||null,categoryCode,customCategoryId,party:workerName,reference:p.reference,note:p.note,revision:p.revision+1,status:"posted",updatedBy:ctx.user._id,workerPaymentId:pay?pay._id:null});
  await entry.save({session});
  if(pay){pay.set({date:p.date,amountPaise:p.amount,accountId:p.accountId,siteId:p.siteId,type:p.paymentType,mode:p.mode,reference:p.reference,note:p.note,status:"posted",revision:entry.revision,updatedBy:ctx.user._id});await pay.save({session});}
  const legs=entryLegs(entry),postings=[...priorLegs.map(l=>({...l,signedPaise:-l.signedPaise,effectiveDate:oldDate!,operation:"reverse" as const})),...legs.map(l=>({...l,effectiveDate:p.date,operation:"apply" as const}))];
  await LedgerPosting.insertMany(postings.map((l,ordinal)=>({...l,organizationId:p.organizationId,entryId:entry._id,revision:entry.revision,ordinal,createdBy:ctx.user._id})),{session,ordered:true});
  await assertAccountBalances(p.organizationId,[...priorLegs,...legs].map(l=>l.accountId),session);
  await audit(ctx,session,old?"finance.entry.update":"finance.entry.create",entry._id,{before:previous,after:auditShape(entry),source:entry.source,workerPaymentId:entry.workerPaymentId??null});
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
