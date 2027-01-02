import {describe,it,expect,vi} from "vitest";
vi.mock("server-only",()=>({}));
vi.mock("next/headers",()=>({cookies:async()=>({})}));
import {accountInput,entryInput,bankEntryInput,bankDirection,movementLegs,payrollBalance,ledgerFeatureAllowed,payrollFeatureAllowed,voidInput} from "../src/modules/finance/policy";
import {FinanceAccount,LedgerEntry,LedgerPosting,WorkerPayment} from "../src/modules/finance/models";
import {canListAccounts,canListLedger,canListPayroll,canPostPayroll,financeCompanyScope} from "../src/modules/finance/access";
import type {TenantContext} from "../src/modules/masters/access";
const org="507f1f77bcf86cd799439011",account="507f1f77bcf86cd799439012",other="507f1f77bcf86cd799439013",site="507f1f77bcf86cd799439014",worker="507f1f77bcf86cd799439015",key="d0565386-caca-4f32-8fce-49b3387b277f";
const entry={organizationId:org,recordId:"",revision:"0",creationKey:key,source:"manual",kind:"out",date:"2024-02-29",amount:"100.05",accountId:account,toAccountId:"",siteId:"",category:"material",party:"",note:"",reference:"",workerId:"",paymentType:"",mode:""};
const bank={organizationId:org,recordId:"",revision:"0",name:"HDFC",type:"bank",last4:"1234",ifsc:"HDFC0001234",openingBalance:"1000.05",openingDate:"2024-01-01",siteId:""};
describe("manual ledger and payroll policy",()=>{
 it("uses integer paise and rejects bad account and entry data",()=>{
  expect(accountInput.parse(bank).openingBalance).toBe(100005);
  for(const p of [{openingBalance:"-1"},{openingBalance:"1.001"},{openingDate:"2024-02-30"},{type:"cash"},{last4:"123456"},{ifsc:"bad"}])expect(accountInput.safeParse({...bank,...p}).success).toBe(false);
  expect(entryInput.parse(entry).amount).toBe(10005);
  for(const amount of ["0","-1","1.001","1e3","NaN","Infinity"])expect(entryInput.safeParse({...entry,amount}).success).toBe(false);
  for(const p of [{date:"2024-02-30"},{category:"client_payment"},{kind:"transfer"},{toAccountId:other},{workerId:worker},{revision:"-1"}])expect(entryInput.safeParse({...entry,...p}).success).toBe(false);
 });
 it("validates explicit two-account transfers and separate worker payments",()=>{
  expect(entryInput.safeParse({...entry,kind:"transfer",category:"",toAccountId:other}).success).toBe(true);
  expect(entryInput.safeParse({...entry,kind:"transfer",category:"",toAccountId:account}).success).toBe(false);
  expect(entryInput.safeParse({...entry,source:"worker",category:"labor",workerId:worker,siteId:site,paymentType:"upad",mode:"cash"}).success).toBe(true);
  expect(entryInput.safeParse({...entry,source:"worker",category:"labor",workerId:worker,paymentType:"upad",mode:"cash"}).success).toBe(false);
  expect(movementLegs({kind:"transfer",accountId:account,toAccountId:other,amountPaise:10005})).toEqual([{accountId:account,signedPaise:-10005},{accountId:other,signedPaise:10005}]);
  expect(voidInput.safeParse({organizationId:org,recordId:worker,revision:"1",reason:""}).success).toBe(false);
 });
 it("keeps exact worker carry-forward and allows an excess advance",()=>{
  expect(payrollBalance(-BigInt(12560),BigInt(100000),BigInt(20000),BigInt(80000),BigInt(40000))).toEqual({carried:BigInt(67440),earned:BigInt(80000),paid:BigInt(40000),payable:BigInt(107440)});
  expect(payrollBalance(BigInt(0),BigInt(0),BigInt(0),BigInt(100),BigInt(200)).payable).toBe(-BigInt(100));
  expect(ledgerFeatureAllowed({features:["workers"]})).toBe(false);expect(payrollFeatureAllowed({features:["ledger"]})).toBe(false);expect(payrollFeatureAllowed({features:["workers"]})).toBe(true);expect(payrollFeatureAllowed({features:["ledger","workers"]})).toBe(true);
 });
 it("requires scope and all-site payroll rights",()=>{
  const ctx={organization:{_id:org},membership:{organizationId:org,siteAccess:"assigned",assignedSiteIds:[site]},owner:false,permissions:["accounts.view","ledger.view","ledger.post","payroll.view","payroll.post"]} as unknown as TenantContext;
  expect(canListAccounts(ctx)).toBe(false);expect(canListLedger(ctx)).toBe(false);expect(canListPayroll(ctx)).toBe(false);expect(canPostPayroll(ctx)).toBe(false);
  expect(financeCompanyScope(ctx,"accounts.view")).toEqual({organizationId:org,_id:{$in:[]}});
  const all={...ctx,membership:{...ctx.membership,siteAccess:"all" as const}};
  expect(canPostPayroll(all)).toBe(true);expect(canPostPayroll({...all,permissions:["payroll.view","payroll.post"]})).toBe(true);expect(canListLedger({...all,permissions:["ledger.view"]})).toBe(false);
 });
 it("accepts only bank credits/debits in the simplified form and reconciles legacy transfers by selected account",()=>{
  const simple={organizationId:org,recordId:"",revision:"0",creationKey:key,accountId:account,kind:"in",amount:"100.05",date:"2024-02-29",title:"Deposit",note:"Deposit"};
  expect(bankEntryInput.parse(simple).amount).toBe(10005);
  expect(bankEntryInput.safeParse({...simple,kind:"transfer"}).success).toBe(false);
  expect(bankEntryInput.safeParse({...simple,amount:"0.001"}).success).toBe(false);
  expect(accountInput.safeParse({...bank,siteId:site}).success).toBe(false);
  expect(bankDirection({kind:"transfer",accountId:account,toAccountId:other},account)).toBe("out");
  expect(bankDirection({kind:"transfer",accountId:account,toAccountId:other},other)).toBe("in");
  expect(bankDirection({kind:"out",accountId:account,toAccountId:""},other)).toBeNull();
 });
 it("enforces schema link and posting constraints",async()=>{
  await expect(new FinanceAccount({organizationId:org,name:"HDFC",nameKey:"hdfc",type:"bank",openingBalancePaise:100,openingDate:"2024-01-01",createdBy:org,updatedBy:org}).validate()).resolves.toBeUndefined();
  const data={organizationId:org,creationKey:key,source:"manual",kind:"out",date:"2024-02-29",amountPaise:10005,accountId:account,categoryCode:"material",createdBy:org,updatedBy:org};
  await expect(new LedgerEntry(data).validate()).resolves.toBeUndefined();
  await expect(new LedgerEntry({...data,source:"worker"}).validate()).rejects.toThrow();
  await expect(new LedgerEntry({...data,kind:"transfer",toAccountId:account,categoryCode:""}).validate()).rejects.toThrow();
  expect(LedgerPosting.schema.path("signedPaise").options.immutable).toBe(true);
  expect(WorkerPayment.schema.indexes().some(([keys,opts])=>keys.ledgerEntryId===1&&opts.unique)).toBe(true);
 });
});
