import {requireTenant,hasPermission} from "@/modules/auth/session";
import {getMessages} from "@/lib/i18n";
import {canListLedger} from "@/modules/finance/access";
import {accountOptions,bankStatementFilters,ledgerRead,statementSummary} from "@/modules/finance/read";
import {bankDirection} from "@/modules/finance/policy";
import {csvCell,decimalMoney} from "@/modules/attendance/policy";
import {escapeHtml,statementXlsx} from "@/modules/finance/statement-export";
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
 const max=10000,[result,period]=await Promise.all([ledgerRead(ctx,filters,accounts,[],1,max+1),statementSummary(ctx,account,filters.from,filters.to)]);
 if(result.total>max)return Response.json({error:"finance_export_limit"},{status:422,headers});
 const info=[[t.company,ctx.organization.name],[t.finance_account,account.name],[t.finance_period,(filters.from||t.finance_all_dates)+" – "+(filters.to||t.finance_all_dates)],[t.finance_period_opening,decimalMoney(BigInt(period.opening))],[t.finance_bank_filtered_in,decimalMoney(BigInt(result.cashIn))],[t.finance_bank_filtered_out,decimalMoney(BigInt(result.cashOut))],[t.finance_period_closing,decimalMoney(BigInt(period.closing))]];
 const heading=[t.finance_date,t.finance_transaction_id,t.finance_title,t.finance_description,t.finance_in,t.finance_out,t.finance_running,t.status_label,t.finance_bank_original_amount];
 const records=result.rows.map(e=>{
  const direction=bankDirection(e,account.id),posted=e.status==="posted",description=[e.note,e.reference,e.voidReason].filter(Boolean).join(" · ");
  return [e.date,e.id,e.title||e.party||(direction==="in"?t.finance_in:t.finance_out),description,posted&&direction==="in"?decimalMoney(e.amountPaise):"",posted&&direction==="out"?decimalMoney(e.amountPaise):"",e.runningBalance===undefined?"":decimalMoney(BigInt(e.runningBalance)),posted?t.finance_status_posted:t.finance_status_void,posted?"":decimalMoney(e.amountPaise)];
 });
 const rows=[...info,[],heading,...records];
 if(raw.format==="xlsx")return new Response(new Uint8Array(statementXlsx(rows)),{headers:{...headers,"Content-Type":"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet","Content-Disposition":'attachment; filename="siteledger-bank-statement.xlsx"'}});
 if(raw.format==="print"){
  const table=(rows:string[][],tag:"td"|"th")=>rows.map(row=>"<tr>"+row.map(v=>"<"+tag+">"+escapeHtml(v)+"</"+tag+">").join("")+"</tr>").join("");
  const html='<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>SiteLedger statement</title><style>body{font:13px system-ui,sans-serif;color:#14284b;margin:24px}h1{font-size:24px}table{border-collapse:collapse;width:100%;margin:16px 0}th,td{text-align:left;padding:7px;border:1px solid #cbd5e1;overflow-wrap:anywhere}th{background:#14284b;color:white}thead{display:table-header-group}tr{break-inside:avoid}.hint{font-size:14px}@media print{.hint{display:none}body{margin:0;font-size:10px}@page{size:A4 landscape;margin:12mm}}</style></head><body><p class="hint">'+escapeHtml(t.finance_print_pdf)+' · Ctrl+P / ⌘P</p><h1>'+escapeHtml(ctx.organization.name+" · "+t.finance_ledger)+'</h1><table>'+table(info,"td")+'</table><table><thead>'+table([heading],"th")+'</thead><tbody>'+table(records,"td")+'</tbody></table><p>'+escapeHtml(t.finance_period_note)+'</p></body></html>';
  return new Response(html,{headers:{...headers,"Content-Type":"text/html; charset=utf-8","Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'"}});
 }
 return new Response("\uFEFF"+rows.map(r=>r.map(csvCell).join(",")).join("\r\n"),{headers:{...headers,"Content-Type":"text/csv; charset=utf-8","Content-Disposition":'attachment; filename="siteledger-bank-statement.csv"'}});
}
