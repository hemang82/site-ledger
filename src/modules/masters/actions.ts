"use server";
import {revalidatePath} from "next/cache";
import type {ClientSession,Types} from "mongoose";
import {connectDB} from "@/lib/db";
import {Audit} from "../auth/models";
import {requireTenant,hasPermission} from "../auth/session";
import {Worker} from "../labor/models";
import {CompanyProfile,Client,Site} from "./models";
import {profileInput,clientInput,siteInput,archiveInput,nameKey} from "./policy";
import {companyDataKey,encryptAccount} from "./secret";
import {authorizeMaster,enforceSiteCapacity,MasterError,type TenantContext} from "./access";
function refresh(){
 for(const path of ["/workspace","/workspace/company","/workspace/clients","/workspace/sites","/workspace/team","/workspace/workers","/workspace/attendance"])revalidatePath(path);
}
function result(error:unknown){
 if(error instanceof MasterError)return error.message;
 if(typeof error==="object"&&error!==null&&"code" in error&&error.code===11000)return "master_duplicate";
 return "master_error";
}
function invalid(error:{issues:{path:PropertyKey[]}[]}){
 const field=String(error.issues[0]?.path[0]??"");
 return ({gstin:"invalid_gstin",pan:"invalid_pan",stateCode:"invalid_state_code",pincode:"invalid_pincode",phone:"invalid_mobile",udyam:"invalid_udyam",udyamCategory:"invalid_udyam",accountNumber:"invalid_bank",startDate:"invalid_site_date",contractValue:"invalid_contract_value"} as Record<string,string>)[field]??"master_invalid";
}
function tenantMatches(ctx:TenantContext,id:string){return String(ctx.organization._id)===id;}
async function audit(ctx:TenantContext,action:string,entityId:Types.ObjectId,session:ClientSession,details?:object){
 await Audit.create([{organizationId:ctx.organization._id,actorId:ctx.user._id,action,entityId,details}],{session});
}
export async function saveCompanyProfile(_:string,form:FormData):Promise<string>{
 const ctx=await requireTenant();
 const parsed=profileInput.safeParse(Object.fromEntries(form));
 if(!parsed.success)return invalid(parsed.error);
 const p=parsed.data;
 if(!ctx.owner||!tenantMatches(ctx,p.organizationId))return "no_access";
 let protectedAccount:string|undefined;
 if(p.bankAction==="replace"){
  try{protectedAccount=encryptAccount(p.accountNumber,p.organizationId,companyDataKey());}catch{return "company_key_required";}
 }
 try{
  const db=await connectDB();
  await db.connection.transaction(async session=>{
   await authorizeMaster(ctx,session,"company.manage");
   const existing=await CompanyProfile.findOne({organizationId:p.organizationId}).select("+bankAccountEncrypted").session(session);
   if((existing?.revision??0)!==p.revision)throw new MasterError("master_conflict");
   const values={legalName:p.legalName,proprietor:p.proprietor,address:p.address,city:p.city,district:p.district,pincode:p.pincode,stateCode:p.stateCode,pan:p.pan||p.gstin.slice(2,12),gstin:p.gstin,udyam:p.udyam,udyamCategory:p.udyamCategory,signatory:p.signatory,gstDefault:p.gstDefault,updatedBy:ctx.user._id};
   const bank=p.bankAction==="replace"?{bankName:p.bankName,branch:p.branch,ifsc:p.ifsc,bankLast4:p.accountNumber.slice(-4),bankAccountEncrypted:protectedAccount}:p.bankAction==="remove"?{bankName:"",branch:"",ifsc:"",bankLast4:"",bankAccountEncrypted:""}:{};
   const profile=existing??new CompanyProfile({organizationId:p.organizationId,...values});
   profile.set({...values,...bank,revision:p.revision+1});await profile.save({session});
   // Never log tax IDs, bank data or other profile contents.
   await audit(ctx,existing?"company_profile.update":"company_profile.create",profile._id,session,{revision:profile.revision,bankAction:p.bankAction});
  });
 }catch(error){return result(error);}
 refresh();return "profile_saved";
}
export async function saveClient(_:string,form:FormData):Promise<string>{
 const ctx=await requireTenant();const parsed=clientInput.safeParse(Object.fromEntries(form));
 if(!parsed.success)return invalid(parsed.error);
 const p=parsed.data,permission=p.recordId?"clients.update":"clients.create";
 if(!tenantMatches(ctx,p.organizationId)||!hasPermission(ctx,permission)||!hasPermission(ctx,"clients.view"))return "no_access";
 try{
  const db=await connectDB();await db.connection.transaction(async session=>{
   await authorizeMaster(ctx,session,permission,undefined,"clients.view");
   const values={name:p.name,nameKey:nameKey(p.name),billingAddress:p.billingAddress,stateCode:p.stateCode,pan:p.pan||p.gstin.slice(2,12),gstin:p.gstin,contactPerson:p.contactPerson,phone:p.phone,email:p.email,updatedBy:ctx.user._id};
   let client;
   if(p.recordId){
    client=await Client.findOne({_id:p.recordId,organizationId:p.organizationId,archived:false,revision:p.revision}).session(session);
    if(!client)throw new MasterError("master_conflict");
    client.set({...values,revision:p.revision+1});await client.save({session});
   }else{
    if(p.revision!==0)throw new MasterError("master_conflict");
    [client]=await Client.create([{...values,organizationId:p.organizationId,createdBy:ctx.user._id}],{session});
   }
   await audit(ctx,p.recordId?"client.update":"client.create",client._id,session,{revision:client.revision});
  });
 }catch(error){return result(error);}
 refresh();return "client_saved";
}
export async function setClientArchived(_:string,form:FormData):Promise<string>{
 const ctx=await requireTenant(),parsed=archiveInput.safeParse(Object.fromEntries(form));
 if(!parsed.success)return invalid(parsed.error);
 const p=parsed.data;
 if(!tenantMatches(ctx,p.organizationId)||!hasPermission(ctx,"clients.update")||!hasPermission(ctx,"clients.view"))return "no_access";
 try{
  const db=await connectDB();await db.connection.transaction(async session=>{
   await authorizeMaster(ctx,session,"clients.update",undefined,"clients.view");
   const client=await Client.findOne({_id:p.recordId,organizationId:p.organizationId,revision:p.revision,archived:!p.archived}).session(session);
   if(!client)throw new MasterError("master_conflict");
   client.archived=p.archived;client.revision++;client.updatedBy=ctx.user._id;await client.save({session});
   await audit(ctx,p.archived?"client.archive":"client.restore",client._id,session);
  });
 }catch(error){return result(error);}
 refresh();return "client_saved";
}
export async function saveSite(_:string,form:FormData):Promise<string>{
 const ctx=await requireTenant(),parsed=siteInput.safeParse(Object.fromEntries(form));
 if(!parsed.success)return invalid(parsed.error);
 const p=parsed.data,siteId=p.recordId||undefined,permission=siteId?"sites.update":"sites.create";
 if(!tenantMatches(ctx,p.organizationId)||!hasPermission(ctx,permission,siteId)||!hasPermission(ctx,"sites.view",siteId))return "no_access";
 try{
  const db=await connectDB();await db.connection.transaction(async session=>{
   const auth=await authorizeMaster(ctx,session,permission,siteId,"sites.view");
   const existing=siteId?await Site.findOne({_id:siteId,organizationId:p.organizationId,archived:false,revision:p.revision}).session(session):null;
   if(siteId&&!existing||!siteId&&p.revision!==0)throw new MasterError("master_conflict");
   if(!siteId)await enforceSiteCapacity(p.organizationId,session);
   const oldClient=String(existing?.clientId??"");
   if(p.clientId!==oldClient){
    // Only members with organization-wide client access can associate a different client.
    if(!auth.owner&&!(auth.member.siteAccess==="all"&&auth.permissions.includes("clients.view")))throw new MasterError("no_access");
    if(p.clientId&&!await Client.exists({_id:p.clientId,organizationId:p.organizationId,archived:false}).session(session))throw new MasterError("client_unavailable");
   }else if(p.clientId&&!await Client.exists({_id:p.clientId,organizationId:p.organizationId}).session(session))throw new MasterError("client_unavailable");
   const values={name:p.name,nameKey:nameKey(p.name),location:p.location,clientId:p.clientId||null,startDate:p.startDate,contractValuePaise:p.contractValue,status:p.status,gstApplicable:p.gstApplicable,updatedBy:ctx.user._id};
   const site=existing??new Site({organizationId:p.organizationId,createdBy:ctx.user._id,...values});
   site.set({...values,revision:p.revision+1});await site.save({session});
   await audit(ctx,existing?"site.update":"site.create",site._id,session,{revision:site.revision});
  });
 }catch(error){return result(error);}
 refresh();return "site_saved";
}
export async function setSiteArchived(_:string,form:FormData):Promise<string>{
 const ctx=await requireTenant(),parsed=archiveInput.safeParse(Object.fromEntries(form));
 if(!parsed.success)return invalid(parsed.error);
 const p=parsed.data;
 if(!tenantMatches(ctx,p.organizationId)||!hasPermission(ctx,"sites.archive",p.recordId)||!hasPermission(ctx,"sites.view",p.recordId))return "no_access";
 try{
  const db=await connectDB();await db.connection.transaction(async session=>{
   await authorizeMaster(ctx,session,"sites.archive",p.recordId,"sites.view");
   const site=await Site.findOne({_id:p.recordId,organizationId:p.organizationId,revision:p.revision,archived:!p.archived}).session(session);
   if(!site)throw new MasterError("master_conflict");
   if(!p.archived)await enforceSiteCapacity(p.organizationId,session);
   if(p.archived&&await Worker.exists({organizationId:p.organizationId,siteId:site._id,active:true}).session(session))throw new MasterError("site_has_active_workers");
   site.archived=p.archived;site.revision++;site.updatedBy=ctx.user._id;await site.save({session});
   await audit(ctx,p.archived?"site.archive":"site.restore",site._id,session);
  });
 }catch(error){return result(error);}
 refresh();return "site_saved";
}
