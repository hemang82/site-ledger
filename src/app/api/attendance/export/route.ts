import {requireTenant} from "@/modules/auth/session";
import {getMessages} from "@/lib/i18n";
import {WorkerTrade} from "@/modules/labor/models";
import {standardTrades} from "@/modules/labor/policy";
import {indiaToday} from "@/modules/billing/read";
import {canExportAttendanceReport} from "@/modules/attendance/access";
import {attendanceReport} from "@/modules/attendance/read";
import {allowedAttendanceDate,monthValid,attendanceTradeFilter} from "@/modules/attendance/policy";
import {attendanceCsv,reportParams} from "@/modules/attendance/report";
export const dynamic="force-dynamic";
export async function GET(request:Request){
 const [ctx,t]=await Promise.all([requireTenant(),getMessages()]);
 const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"};
 if(!canExportAttendanceReport(ctx))return Response.json({error:"no_access"},{status:403,headers});
 const raw=Object.fromEntries(new URL(request.url).searchParams),today=indiaToday();
 if((raw.mode&&raw.mode!=="day"&&raw.mode!=="month")||(raw.date&&!allowedAttendanceDate(raw.date,today))||(raw.month&&(!monthValid(raw.month)||raw.month>today.slice(0,7))))return Response.json({error:"attendance_invalid_date"},{status:400,headers});
 if(!attendanceTradeFilter.safeParse(raw.trade).success)return Response.json({error:"attendance_invalid"},{status:400,headers});
 const p=reportParams(raw,today);
 if(!canExportAttendanceReport(ctx,p.site))return Response.json({error:"no_access"},{status:403,headers});
 const report=await attendanceReport(ctx,p.mode,p.mode==="day"?p.date:p.month+"-01",p.site,p.trade);
 if(report.error)return Response.json({error:report.error},{status:report.error==="no_access"?403:422,headers});
 const tradeKeys=[...new Set(report.records.map(r=>r.tradeKey??"unknown"))];
 const custom=p.mode==="day"?await WorkerTrade.find({organizationId:ctx.organization._id,_id:{$in:tradeKeys.filter(k=>/^[a-f0-9]{24}$/i.test(k))}}).select("name").lean():[];
 const tradeNames=new Map(tradeKeys.map(k=>[k,standardTrades.some(x=>x===k)?t[`trade_${k as typeof standardTrades[number]}`]:custom.find(c=>String(c._id)===k)?.name??t.attendance_trade_unknown]));
 const csv=attendanceCsv(report.records,p.mode,p.month,new Map(report.sites.map(s=>[s.id,s.name])),t,p.mode==="day"?tradeNames:undefined);
 return new Response(csv,{headers:{...headers,"Content-Type":"text/csv; charset=utf-8","Content-Disposition":'attachment; filename="hajari-'+(p.mode==="day"?p.date:p.month)+(p.trade?"-"+p.trade:"")+'.csv"'}});
}
