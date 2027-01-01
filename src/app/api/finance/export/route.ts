import {requireTenant,hasPermission} from "@/modules/auth/session";
import {getMessages} from "@/lib/i18n";
import {canListLedger,financeAnchor} from "@/modules/finance/access";
import {accountOptions,financeSites,categoryOptions,ledgerFilters,ledgerRead} from "@/modules/finance/read";
import {categoryName} from "@/modules/finance/labels";
import {csvCell,decimalMoney} from "@/modules/attendance/policy";
export const dynamic="force-dynamic";
export async function GET(request:Request){
 const [ctx,t]=await Promise.all([requireTenant(),getMessages()]);
 const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"};
 const anchor=financeAnchor(ctx);
 if(!canListLedger(ctx)||!hasPermission(ctx,"reports.view",anchor)||!hasPermission(ctx,"reports.export",anchor))return Response.json({error:"no_access"},{status:403,headers});
 const [accounts,sites,categories]=await Promise.all([accountOptions(ctx),financeSites(ctx),categoryOptions(ctx)]);
 const raw=Object.fromEntries(new URL(request.url).searchParams),filters=ledgerFilters(raw,accounts,sites,categories);
 if(raw.account&&raw.account!==filters.account||raw.site&&raw.site!==filters.site)return Response.json({error:"no_access"},{status:403,headers});
 if(raw.from&&raw.from!==filters.from||raw.to&&raw.to!==filters.to)return Response.json({error:"finance_invalid_date"},{status:400,headers});
 const max=2000,result=await ledgerRead(ctx,filters,accounts,categories,1,max+1);
 if(result.total>max)return Response.json({error:"finance_export_limit"},{status:422,headers});
 const name=(id:string)=>accounts.find(a=>a.id===id)?.name??"";
 const rows=[[t.finance_date,t.finance_payment_type,t.finance_amount,t.finance_account,t.finance_to_account,t.finance_site,t.finance_category,t.finance_source,t.finance_party,t.finance_reference,t.finance_note,t.status_label,t.finance_running,t.finance_void_reason],...result.rows.map(e=>[e.date,t[`finance_${e.kind}`],decimalMoney(e.amountPaise),name(e.accountId),name(e.toAccountId),sites.find(s=>s.id===e.siteId)?.name??t.finance_company_wide,categoryName(t,categories,e.category),e.source==="worker"?t.finance_linked:t.finance_manual,e.party,e.reference,e.note,e.status==="posted"?t.finance_status_posted:t.finance_status_void,e.runningBalance===undefined?"":decimalMoney(BigInt(e.runningBalance)),e.voidReason])];
 return new Response("\uFEFF"+rows.map(r=>r.map(csvCell).join(",")).join("\r\n"),{headers:{...headers,"Content-Type":"text/csv; charset=utf-8","Content-Disposition":'attachment; filename="siteledger-khatabook.csv"'}});
}
