import {describe,it,expect,vi} from "vitest";
vi.mock("server-only",()=>({}));
vi.mock("next/headers",()=>({cookies:async()=>({})}));
import {attendanceBatchSchema,attendanceDaySchema,attendanceBulkSchema,attendanceTradeFilter,upadAmountState,wagePaise,parseOt,allowedAttendanceDate,shiftDate,daysInMonth,monthValid,exactMoney,decimalMoney,csvCell,attendanceFeatureAllowed} from "../src/modules/attendance/policy";
import {Attendance} from "../src/modules/attendance/models";
import {attendanceScope,canListAttendance,canViewAttendanceReport,canExportAttendanceReport} from "../src/modules/attendance/access";
import type {TenantContext} from "../src/modules/masters/access";
import {musterRows,reportTotals,attendanceCsv,reportParams} from "../src/modules/attendance/report";
import en from "../src/messages/en.json";
const org="507f1f77bcf86cd799439011",worker="507f1f77bcf86cd799439012",site="507f1f77bcf86cd799439013";
const row={workerId:worker,siteId:site,revision:0,workerRevision:1,status:"H",otHalfHours:1,remark:""};
const input={organizationId:org,date:"2024-02-29",rows:[row]};
describe("attendance policy",()=>{
 it("calculates integer paise, rounding combined daily wage once",()=>{
  expect(wagePaise("P",75025,9400,0)).toBe(75025);
  expect(wagePaise("H",75025,9400,0)).toBe(37513);
  expect(wagePaise("H",75025,9401,1)).toBe(42213);
  expect(wagePaise("A",75025,9401,1)).toBe(4701);
  expect(wagePaise("A",75025,9400,0)).toBe(0);
  expect(wagePaise("P",9999999999,9999999999,32)).toBe(169999999983);
 });
 it("accepts only 0–16 hours in half-hour increments",()=>{
  for(const [v,h] of [["0",0],["0.5",1],["1.50",3],["16",32]] as const)expect(parseOt(v)).toBe(h);
  for(const v of ["16.5","-1","0.25","1e1","","NaN","Infinity"])expect(parseOt(v)).toBeNull();
 });
 it("validates unique worker rows, IDs, revisions, status and remark",()=>{
  expect(attendanceBatchSchema.safeParse(input).success).toBe(true);
  for(const patch of [{status:"X"},{otHalfHours:33},{otHalfHours:0.5},{revision:-1},{workerId:"wrong"},{remark:"x".repeat(301)}])expect(attendanceBatchSchema.safeParse({...input,rows:[{...row,...patch}]}).success).toBe(false);
  expect(attendanceBatchSchema.safeParse({...input,rows:[row,row]}).success).toBe(false);
  expect(attendanceBatchSchema.safeParse({...input,rows:[]}).success).toBe(false);
 });
 it("accepts optional Upad with marks or for an already saved mark; rejects duplicates, stale site/revision and invalid money",()=>{
  const upad={workerId:worker,siteId:site,attendanceRevision:0,accountId:org,creationKey:"d0565386-caca-4f32-8fce-49b3387b277f",amount:"125.50"};
  const batch={...input,upads:[upad]};
  expect(attendanceDaySchema.parse(batch).upads[0].amount).toBe(12550);
  expect(attendanceDaySchema.safeParse({...input,rows:[],upads:[{...upad,attendanceRevision:1}]}).success).toBe(true);
  expect(attendanceDaySchema.safeParse({...input,rows:[],upads:[upad]}).success).toBe(false);
  expect(attendanceDaySchema.safeParse({...input,rows:[],upads:[]}).success).toBe(false);
  expect(attendanceDaySchema.safeParse({...batch,upads:[upad,upad]}).success).toBe(false);
  for(const patch of [{siteId:org},{attendanceRevision:1},{amount:"0"},{amount:"-1"},{amount:"1.001"},{amount:"1e5"},{creationKey:"invalid"},{accountId:"invalid"}])expect(attendanceDaySchema.safeParse({...batch,upads:[{...upad,...patch}]}).success).toBe(false);
  expect(attendanceDaySchema.safeParse({...input,rows:[],upads:[{...upad,attendanceRevision:1},{...upad,workerId:site,attendanceRevision:1}]}).success).toBe(false);
  for(const blank of [""," ","0","0.00","00"])expect(upadAmountState(blank).kind).toBe("empty");
  for(const invalid of ["-0","1.001","1e2","0.000","NaN","1000000000000.00"])expect(upadAmountState(invalid).kind).toBe("invalid");
  expect(upadAmountState("123.45")).toEqual({kind:"valid",paise:12345});
 });
 it("uses valid IST calendar days and leap-month matrix",()=>{
  expect(allowedAttendanceDate("2024-02-29","2024-03-01")).toBe(true);expect(allowedAttendanceDate("2024-02-30","2024-03-01")).toBe(false);
  expect(allowedAttendanceDate("2024-03-02","2024-03-01")).toBe(false);
  expect(shiftDate("2024-03-01",-1)).toBe("2024-02-29");expect(shiftDate("2024-12-31",1)).toBe("2025-01-01");
  expect(daysInMonth("2024-02")).toBe(29);expect(daysInMonth("2023-02")).toBe(28);expect(monthValid("2024-13")).toBe(false);
 });
 it("supports scoped attendance without worker master access",()=>{
  const ctx={organization:{_id:org},membership:{organizationId:org,siteAccess:"assigned",assignedSiteIds:[site]},owner:false,permissions:["attendance.view"]} as unknown as TenantContext;
  expect(canListAttendance(ctx)).toBe(true);expect(attendanceScope(ctx)).toEqual({organizationId:org,siteId:{$in:[site]}});
  expect(canViewAttendanceReport(ctx)).toBe(false);expect(canExportAttendanceReport({...ctx,permissions:["attendance.view","reports.view"]})).toBe(false);expect(canExportAttendanceReport({...ctx,permissions:["attendance.view","reports.view","reports.export"]})).toBe(true);
  expect(attendanceScope({...ctx,permissions:[]})).toEqual({organizationId:org,siteId:{$in:[]}});
  expect(attendanceFeatureAllowed({features:["workers"]})).toBe(false);expect(attendanceFeatureAllowed(null)).toBe(true);
 });
 it("validates work type filters and legacy-compatible immutable attendance trade snapshots",async()=>{
  const base={organizationId:org,date:input.date,siteId:site,kind:"present"};
  expect(attendanceBulkSchema.parse(base)).toMatchObject({trade:"",q:""});
  expect(attendanceBulkSchema.safeParse({...base,trade:"centering",q:"Helper"}).success).toBe(true);
  expect(attendanceBulkSchema.safeParse({...base,trade:"invalid"}).success).toBe(false);
  expect(attendanceTradeFilter.safeParse(worker).success).toBe(true);
  const data={organizationId:org,workerId:worker,date:input.date,siteId:site,workerNameSnapshot:"QA Worker",workerRevisionSnapshot:1,rateSnapshotPaise:75025,otRateSnapshotPaise:9401,status:"H",otHalfHours:1,wagePaise:42213,createdBy:org,updatedBy:org};
  await expect(new Attendance({...data,tradeKeySnapshot:"centering"}).validate()).resolves.toBeUndefined();
  await expect(new Attendance({...data,tradeKeySnapshot:worker}).validate()).resolves.toBeUndefined();
  await expect(new Attendance({...data,tradeKeySnapshot:"invalid"}).validate()).rejects.toThrow();
  expect(Attendance.schema.path("tradeKeySnapshot").options.immutable).toBe(true);
 });
 it("validates actual persisted calculated wage and immutable snapshot definitions",async()=>{
  const data={organizationId:org,workerId:worker,date:input.date,siteId:site,workerNameSnapshot:"QA Worker",workerRevisionSnapshot:1,rateSnapshotPaise:75025,otRateSnapshotPaise:9401,status:"H",otHalfHours:1,wagePaise:42213,createdBy:org,updatedBy:org};
  await expect(new Attendance(data).validate()).resolves.toBeUndefined();
  await expect(new Attendance({...data,wagePaise:42212}).validate()).rejects.toThrow();
  await expect(new Attendance({...data,otHalfHours:33}).validate()).rejects.toThrow();
  expect(Attendance.schema.path("rateSnapshotPaise").options.immutable).toBe(true);
  expect(Attendance.schema.indexes().some(([keys,opts])=>keys.organizationId===1&&keys.date===1&&keys.workerId===1&&opts.unique)).toBe(true);
 });
 it("uses arbitrary precision totals, month matrix and non-executable CSV values",()=>{
  const record={workerId:worker,name:"=HYPERLINK(\"bad\")",siteId:site,date:"2024-02-01",status:"H" as const,otHalfHours:1,rateSnapshotPaise:75025,otRateSnapshotPaise:9401,wagePaise:42213,remark:"\t=1+1"};
  const records=[record,{...record,date:"2024-02-29",status:"P" as const,wagePaise:79726}];
  expect(reportTotals(records)).toEqual({P:1,H:1,A:0,otHalfHours:2,wage:BigInt(121939)});
  const muster=musterRows(records)[0];expect(muster.days[2]).toBeUndefined();expect(muster.days[29].status).toBe("P");
  expect(exactMoney("900719925474099301")).toBe("₹9,00,71,99,25,47,40,993.01");
  expect(decimalMoney(BigInt(121939))).toBe("1219.39");
  expect(csvCell("=1+1")).toBe('"\'=1+1"');expect(csvCell("a,b")).toBe('"a,b"');
  expect(attendanceCsv(records,"day","2024-02",new Map([[site,"Site"]]),en)).toContain("'=HYPERLINK");
  expect(attendanceCsv(records,"month","2024-02",new Map(),en)).toContain('"29"');
  expect(reportParams({mode:"day",date:"2024-02-29"},"2024-03-01").date).toBe("2024-02-29");
 });
});
