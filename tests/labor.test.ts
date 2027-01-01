import {describe,it,expect,vi} from "vitest";
vi.mock("server-only",()=>({}));
vi.mock("next/headers",()=>({cookies:async()=>({})}));
import {randomUUID} from "node:crypto";
import {dailyRateSchema,overtimeRateSchema,openingBalanceSchema,defaultOvertimePaise,workerInput,workerFeatureAllowed,tradeInput,contractorInput,workerStatusInput} from "../src/modules/labor/policy";
import {Worker,Contractor,WorkerTrade} from "../src/modules/labor/models";
import {canListWorkers,workerScope,workerSiteScope} from "../src/modules/labor/access";
import type {TenantContext} from "../src/modules/masters/access";
const id="507f1f77bcf86cd799439011",site="507f1f77bcf86cd799439012";
const identity={organizationId:id,recordId:"",revision:"0"};
const valid={...identity,creationKey:randomUUID(),name:"કડીયો અમિત",phone:"9876543210",siteId:site,trade:"mason",contractorId:"",dailyRate:"750.25",otRate:"",openingBalance:"-125.60",joinedOn:"2024-02-29",notes:"QA"};
describe("Phase 5 labor master policy",()=>{
 it("parses exact INR paise with bounded scale",()=>{
  expect(dailyRateSchema.parse("750.25")).toBe(75025);
  expect(dailyRateSchema.parse("99999999.99")).toBe(9999999999);
  for(const v of ["0","-1","1.001","1e3","1,000","Infinity","","100000000","0.00"])expect(dailyRateSchema.safeParse(v).success).toBe(false);
  expect(overtimeRateSchema.parse("0")).toBe(0);
  expect(overtimeRateSchema.safeParse("-0.01").success).toBe(false);
 });
 it("calculates positive payable and negative advance exactly",()=>{
  expect(openingBalanceSchema.parse("1.01")).toBe(101);
  expect(openingBalanceSchema.parse("-125.60")).toBe(-12560);
  expect(openingBalanceSchema.parse("-0.00")).toBe(0);
  expect(openingBalanceSchema.parse("-9999999999.99")).toBe(-999999999999);
  for(const v of ["-10000000000.00","1.001","--1","", "NaN"])expect(openingBalanceSchema.safeParse(v).success).toBe(false);
 });
 it("implements nearest-rupee default OT, including half-up and explicit zero",()=>{
  expect(defaultOvertimePaise(75025)).toBe(9400);
  expect(defaultOvertimePaise(80400)).toBe(10100);
  expect(defaultOvertimePaise(80399)).toBe(10000);
  expect(workerInput.parse(valid).otRatePaise).toBe(9400);
  expect(workerInput.parse({...valid,otRate:"0"}).otRatePaise).toBe(0);
 });
 it("validates IDs, Indian mobile, date, name, UUID and notes",()=>{
  for(const patch of [{phone:"123"},{phone:"1234567890"},{joinedOn:"2023-02-29"},{siteId:""},{contractorId:"bad"},{creationKey:"x"},{name:"  "},{notes:"\u0000"},{trade:"bad"}])
   expect(workerInput.safeParse({...valid,...patch}).success,JSON.stringify(patch)).toBe(false);
  expect(workerInput.parse({...valid,phone:""}).phone).toBe("");
  expect(workerInput.parse({...valid,trade:id}).tradeId).toBe(id);
  expect(workerInput.parse({...valid,trade:id}).tradeCode).toBe("custom");
  expect(workerInput.parse(valid).tradeId).toBeNull();
 });
 it("validates directory fields and requires revision on status mutation",()=>{
  expect(tradeInput.safeParse({...identity,name:"Mason"}).success).toBe(false);
  expect(tradeInput.safeParse({...identity,name:"Scaffolding"}).success).toBe(true);
  expect(contractorInput.safeParse({...identity,name:"QA subcontractor",phone:"1"}).success).toBe(false);
  expect(workerStatusInput.safeParse({...identity,recordId:id,siteId:site,active:"false"}).success).toBe(true);
 });
 it("retains no-current-period policy while enforcing current plan workers flag",()=>{
  expect(workerFeatureAllowed(null)).toBe(true);
  expect(workerFeatureAllowed({features:["sites"]})).toBe(false);
  expect(workerFeatureAllowed({features:["workers"]})).toBe(true);
 });
 it("builds site-limited query even without sites.view, never returning unrestricted scope for empty assignment",()=>{
  const ctx={organization:{_id:id},membership:{organizationId:id,siteAccess:"assigned",assignedSiteIds:[site]},owner:false,permissions:["workers.view"]} as unknown as TenantContext;
  expect(canListWorkers(ctx)).toBe(true);expect(workerScope(ctx)).toEqual({organizationId:id,siteId:{$in:[site]}});
  expect(workerSiteScope(ctx)).toEqual({organizationId:id,_id:{$in:[site]}});
  const denied={...ctx,membership:{...ctx.membership,assignedSiteIds:[]}};
  expect(canListWorkers(denied)).toBe(false);expect(workerScope(denied)).toEqual({organizationId:id,siteId:{$in:[]}});
 });
 it("validates persisted schemas, integer rate precision and custom trade reference pair",async()=>{
  const p={organizationId:id,createdBy:id,updatedBy:id,creationKey:valid.creationKey,name:valid.name,siteId:site,tradeCode:"mason",dailyRatePaise:75025,otRatePaise:9400,openingBalancePaise:-12560,joinedOn:valid.joinedOn};
  await expect(new Worker(p).validate()).resolves.toBeUndefined();
  await expect(new Worker({...p,tradeCode:"custom"}).validate()).rejects.toThrow();
  await expect(new Worker({...p,dailyRatePaise:0.5}).validate()).rejects.toThrow();
  await expect(new Worker({...p,tradeId:id}).validate()).rejects.toThrow();
  await expect(new WorkerTrade({organizationId:id,createdBy:id,updatedBy:id,name:"QA Trade",nameKey:"wrong"}).validate()).rejects.toThrow();
  await expect(new Contractor({organizationId:id,createdBy:id,updatedBy:id,name:"QA Contractor",nameKey:"qa contractor",phone:"123"}).validate()).rejects.toThrow();
 });
});
