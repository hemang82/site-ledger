import {requireTenant} from "@/modules/auth/session";
import {getMessages} from "@/lib/i18n";
import {indiaToday} from "@/modules/billing/read";
import {canExportAttendanceReport} from "@/modules/attendance/access";
import {attendanceReport} from "@/modules/attendance/read";
import {allowedAttendanceDate,monthValid} from "@/modules/attendance/policy";
import {attendanceCsv,reportParams} from "@/modules/attendance/report";
export const dynamic="force-dynamic";
export async function GET(request:Request){
 const [ctx,t]=await Promise.all([requireTenant(),getMessages()]);
 const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"};
 if(!canExportAttendanceReport(ctx))return Response.json({error:"no_access"},{status:403,headers});
 const raw=Object.fromEntries(new URL(request.url).searchParams),today=indiaToday();
 if((raw.mode&&raw.mode!=="day"&&raw.mode!=="month")||(raw.date&&!allowedAttendanceDate(raw.date,today))||(raw.month&&(!monthValid(raw.month)||raw.month>today.slice(0,7))))return Response.json({error:"attendance_invalid_date"},{status:400,headers});
 const p=reportParams(raw,today);
 if(!canExportAttendanceReport(ctx,p.site))return Response.json({error:"no_access"},{status:403,headers});
 const report=await attendanceReport(ctx,p.mode,p.mode==="day"?p.date:p.month+"-01",p.site);
 if(report.error)return Response.json({error:report.error},{status:report.error==="no_access"?403:422,headers});
 const csv=attendanceCsv(report.records,p.mode,p.month,new Map(report.sites.map(s=>[s.id,s.name])),t);
 return new Response(csv,{headers:{...headers,"Content-Type":"text/csv; charset=utf-8","Content-Disposition":'attachment; filename="hajari-'+(p.mode==="day"?p.date:p.month)+'.csv"'}});
}
