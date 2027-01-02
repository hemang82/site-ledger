"use server";
import {revalidatePath} from "next/cache";
import {connectDB} from "@/lib/db";
import {requireTenant} from "../auth/session";
import {authorizeMaster,MasterError} from "../masters/access";
import {indiaToday} from "../billing/read";
import {Worker} from "../labor/models";
import {LabourPayment} from "./models";
import {settlementInput,voidInput} from "./policy";
import {canPostPayroll} from "./access";
import {writeLabourPayment} from "./labour-write";
import {audit} from "./entry-write";
function refresh(){for(const path of ["/workspace","/workspace/attendance","/workspace/payroll","/workspace/workers"])revalidatePath(path);}
function error(e:unknown){return e instanceof MasterError?e.message:"finance_error";}
export async function settleLabour(_:string,form:FormData){
 const ctx=await requireTenant(),parsed=settlementInput.safeParse(Object.fromEntries(form));
 if(!parsed.success)return "finance_invalid";
 const p=parsed.data;
 if(String(ctx.organization._id)!==p.organizationId||!canPostPayroll(ctx))return "no_access";
 if(p.date>indiaToday())return "finance_invalid_date";
 try{const db=await connectDB();await db.connection.transaction(async session=>{
  const auth=await authorizeMaster(ctx,session,"payroll.post",undefined,"payroll.view");
  const w=await Worker.findOne({_id:p.workerId,organizationId:p.organizationId}).session(session);
  if(!w)throw new MasterError("finance_worker_unavailable");
  await writeLabourPayment(ctx,auth,{...p,siteId:String(w.siteId),type:"paghar"},session);
 });}catch(e){refresh();return error(e);}refresh();return "labour_settled";
}
export async function voidLabourPayment(_:string,form:FormData){
 const ctx=await requireTenant(),parsed=voidInput.safeParse(Object.fromEntries(form));
 if(!parsed.success)return "finance_invalid";
 const p=parsed.data;if(String(ctx.organization._id)!==p.organizationId||!canPostPayroll(ctx))return "no_access";
 try{const db=await connectDB();await db.connection.transaction(async session=>{
  await authorizeMaster(ctx,session,"payroll.post",undefined,"payroll.view");
  const payment=await LabourPayment.findOne({_id:p.recordId,organizationId:p.organizationId,status:"posted",revision:p.revision}).session(session);
  if(!payment)throw new MasterError("finance_conflict");
  payment.status="void";payment.voidReason=p.reason;payment.revision++;payment.updatedBy=ctx.user._id;
  await payment.save({session});
  await audit(ctx,session,"labour.payment.void",payment._id,{workerId:String(payment.workerId),amountPaise:payment.amountPaise,reason:p.reason});
 });}catch(e){return error(e);}refresh();return "labour_payment_voided";
}
