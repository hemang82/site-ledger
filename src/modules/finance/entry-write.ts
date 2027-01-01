import "server-only";
import {Types,type ClientSession} from "mongoose";
import {Audit} from "../auth/models";
import {MasterError,type TenantContext} from "../masters/access";
import {Site} from "../masters/models";
import {Worker} from "../labor/models";
import {FinanceAccount,FinanceCategory,LedgerEntry,LedgerPosting,WorkerPayment} from "./models";
import {movementLegs,type FinancialEntryInput} from "./policy";
import {actorPermission,actorFinance,enforceFinanceFeature,type FinanceActor} from "./access";
import {assertAccountBalances} from "./balances";

export const siteOf=(id:unknown)=>id?String(id):undefined;
export async function audit(ctx:TenantContext,session:ClientSession,action:string,id:Types.ObjectId,details:object){await Audit.create([{organizationId:ctx.organization._id,actorId:ctx.user._id,action,entityId:id,details}],{session});}
export async function validateSite(org:string,siteId:string|undefined,session:ClientSession){
 if(siteId&&!await Site.exists({_id:siteId,organizationId:org}).session(session))throw new MasterError("finance_site_unavailable");
}

type EntryDoc=InstanceType<typeof LedgerEntry>;
async function checkAccount(auth:FinanceActor,org:string,id:string,permission:"ledger.post"|"ledger.reverse",session:ClientSession){
 const account=await FinanceAccount.findOne({_id:id,organizationId:org}).session(session);
 if(!account)throw new MasterError("finance_account_unavailable");
 if(!actorFinance(auth,permission,siteOf(account.siteId)))throw new MasterError("no_access");
 return account;
}
export async function checkOld(auth:FinanceActor,entry:EntryDoc,permission:"ledger.post"|"ledger.reverse",session:ClientSession){
 if(!actorFinance(auth,permission,siteOf(entry.siteId)))throw new MasterError("no_access");
 await checkAccount(auth,String(entry.organizationId),String(entry.accountId),permission,session);
 if(entry.toAccountId)await checkAccount(auth,String(entry.organizationId),String(entry.toAccountId),permission,session);
 if(entry.source==="worker"&&(!actorPermission(auth,"payroll.view")||!actorPermission(auth,"payroll.post")))throw new MasterError("no_access");
}
export function entryLegs(e:EntryDoc){return movementLegs({kind:e.kind,accountId:String(e.accountId),toAccountId:e.toAccountId?String(e.toAccountId):null,amountPaise:e.amountPaise});}
export function auditShape(e:EntryDoc){return {kind:e.kind,revision:e.revision,date:e.date,amountPaise:e.amountPaise,accountId:String(e.accountId),toAccountId:e.toAccountId?String(e.toAccountId):null,siteId:e.siteId?String(e.siteId):null,category:e.categoryCode,customCategoryId:e.customCategoryId?String(e.customCategoryId):null,status:e.status};}

/** All callers must enter a transaction and obtain the fresh organization authorization/lock first. */
export async function writeFinancialEntry(ctx:TenantContext,auth:FinanceActor,p:FinancialEntryInput,session:ClientSession){
  if(String(ctx.organization._id)!==p.organizationId||String(auth.org._id)!==p.organizationId)throw new MasterError("no_access");
  const site=siteOf(p.siteId);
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
}
