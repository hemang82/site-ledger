import {describe,it,expect,vi} from "vitest";
vi.mock("server-only",()=>({}));
import {statementPeriods} from "../src/modules/finance/statement-period";
import {statementXlsx,escapeHtml} from "../src/modules/finance/statement-export";
import {settlementInput,bankEntryInput} from "../src/modules/finance/policy";
import {LabourPayment} from "../src/modules/finance/models";
describe("Independent ledger reports and settlement",()=>{
 it("selects the Indian fiscal year across April and January",()=>{
  expect(statementPeriods("2027-01-02").financial).toEqual({from:"2026-04-01",to:"2027-01-02"});
  expect(statementPeriods("2027-04-01").previous).toEqual({from:"2026-04-01",to:"2027-03-31"});
 });
 it("creates OOXML with escaped text and no formula elements",()=>{
  const bytes=statementXlsx([["=HYPERLINK(\"evil\")","<script>","ગુજરાતી"]]);
  expect(bytes.readUInt32LE(0)).toBe(0x04034b50);
  expect(bytes.toString()).toContain("xl/worksheets/sheet1.xml");
  expect(bytes.toString()).toContain("&lt;script&gt;");
  expect(bytes.toString()).not.toContain("<f>");
  expect(escapeHtml("<img src=x>")).toBe("&lt;img src=x&gt;");
 });
 it("requires title and validates positive exact settlement",()=>{
  const id="507f1f77bcf86cd799439011",key="d0565386-caca-4f32-8fce-49b3387b277f";
  const p={organizationId:id,workerId:id,date:"2027-01-02",creationKey:key,amount:"100.25",expectedDue:"10025"};
  expect(settlementInput.parse(p).amount).toBe(10025);
  expect(settlementInput.safeParse({...p,amount:"0"}).success).toBe(false);
  expect(bankEntryInput.safeParse({...p,recordId:"",revision:"0",kind:"in",accountId:id,title:""}).success).toBe(false);
  expect(LabourPayment.schema.path("accountId")).toBeUndefined();
  expect(LabourPayment.schema.path("ledgerEntryId")).toBeUndefined();
  expect(LabourPayment.schema.indexes().some(([keys,opts])=>keys.creationKey===1&&opts.unique)).toBe(true);
 });
});
