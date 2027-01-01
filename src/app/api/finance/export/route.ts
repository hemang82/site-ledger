import {requireTenant,hasPermission} from "@/modules/auth/session";
import {getMessages} from "@/lib/i18n";
import {canListLedger} from "@/modules/finance/access";
import {accountOptions,bankStatementFilters,ledgerRead} from "@/modules/finance/read";
import {bankDirection} from "@/modules/finance/policy";
import {csvCell,decimalMoney} from "@/modules/attendance/policy";
export const dynamic="force-dynamic";
export async function GET(request:Request){
 const [ctx,t]=await Promise.all([requireTenant(),getMessages()]);
 const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"};
 if(!canListLedger(ctx)||!hasPermission(ctx,"reports.view")||!hasPermission(ctx,"reports.export"))return Response.json({error:"no_access"},{status:403,headers});
 const accounts=await accountOptions(ctx),raw=Object.fromEntries(new URL(request.url).searchParams);
 const account=accounts.find(a=>a.id===raw.account);
 if(!account)return Response.json({error:"no_access"},{status:403,headers});
 const filters=bankStatementFilters(raw,accounts);
 if(raw.from&&raw.from!==filters.from||raw.to&&raw.to!==filters.to)return Response.json({error:"finance_invalid_date"},{status:400,headers});
 const max=2000,result=await ledgerRead(ctx,filters,accounts,[],1,max+1);
 if(result.total>max)return Response.json({error:"finance_export_limit"},{status:422,headers});
 const rows=[[t.finance_date,t.finance_bank_select,t.finance_bank_details,t.finance_in,t.finance_out,t.finance_running,t.status_label,t.finance_bank_original_amount],...result.rows.map(e=>{
  const direction=bankDirection(e,account.id),posted=e.status==="posted",description=[e.party,e.note,e.reference,e.kind==="transfer"?t.finance_transfer:"",e.voidReason].filter(Boolean).join(" · ");
  return [e.date,account.name,description,posted&&direction==="in"?decimalMoney(e.amountPaise):"",posted&&direction==="out"?decimalMoney(e.amountPaise):"",e.runningBalance===undefined?"":decimalMoney(BigInt(e.runningBalance)),posted?t.finance_status_posted:t.finance_status_void,posted?"":decimalMoney(e.amountPaise)];
 })];
 return new Response("\uFEFF"+rows.map(r=>r.map(csvCell).join(",")).join("\r\n"),{headers:{...headers,"Content-Type":"text/csv; charset=utf-8","Content-Disposition":'attachment; filename="siteledger-bank-statement.csv"'}});
}
