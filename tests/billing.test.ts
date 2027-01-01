import {describe,it,expect,vi} from "vitest";
import {Types} from "mongoose";
vi.mock("server-only",()=>({}));
import {paiseSchema,planInput,paymentInput,parsePaidDate,periodEnd,periodState,money} from "../src/modules/billing/policy";
import {SubscriptionPlan,SubscriptionPayment,SubscriptionPeriod} from "../src/modules/billing/models";
import en from "../src/messages/en.json";
import gu from "../src/messages/gu.json";
const id=new Types.ObjectId();
const terms={name:"Standard",version:1,monthly:99999,yearly:999999,trialDays:14,siteLimit:5,userLimit:10,features:["sites"]};
describe("billing invariants",()=>{
 it.each(["0","-1","1.001","1e3","1,000","NaN","Infinity","1000000000000",""] )("rejects invalid rupee amount %s",v=>expect(paiseSchema.safeParse(v).success).toBe(false));
 it("uses exact integer paise",()=>{
  expect(paiseSchema.parse("0.01")).toBe(1);
  expect(paiseSchema.parse("1999.99")).toBe(199999);
  expect(paiseSchema.parse("999999999999.99")).toBe(99999999999999);
  expect(money(123456700)).toBe("₹12,34,567.00");
 });
 it("validates plan limits, features and normalized payment reference",()=>{
  const p={name:"સ્ટાન્ડર્ડ",monthly:"999.99",yearly:"9999",trialDays:"14",siteLimit:"5",userLimit:"10",features:["sites"]};
  expect(planInput.safeParse(p).success).toBe(true);
  for(const bad of [{trialDays:"91"},{siteLimit:"0"},{userLimit:"1.1"},{features:[]},{features:["sites","sites"]},{features:["unknown"]}])expect(planInput.safeParse({...p,...bad}).success).toBe(false);
  const payment={organizationId:String(id),planId:String(id),version:"1",cycle:"monthly",amount:"999.99",method:"upi",reference:"abc-123",paidDate:"2027-01-01",note:""};
  expect(paymentInput.parse(payment).reference).toBe("ABC-123");
  expect(paymentInput.safeParse({...payment,organizationId:"bad"}).success).toBe(false);
 });
 it("rejects invalid and future Indian business dates",()=>{
  const now=new Date("2027-01-01T02:00:00Z");
  expect(parsePaidDate("2027-01-01",now)?.toISOString()).toBe("2026-12-31T18:30:00.000Z");
  for(const d of ["2026-02-30","2027-01-02","2026-13-01","bad"])expect(parsePaidDate(d,now)).toBeNull();
 });
 it("clamps monthly/yearly dates including leap years and IST midnight",()=>{
  expect(periodEnd(new Date("2027-01-31T00:00:00+05:30"),"monthly").toISOString()).toBe("2027-02-27T18:30:00.000Z");
  expect(periodEnd(new Date("2028-02-29T10:20:00+05:30"),"yearly").toISOString()).toBe("2029-02-28T04:50:00.000Z");
  const period={kind:"paid",startsAt:new Date("2027-01-01"),endsAt:new Date("2027-02-01")};
  expect(periodState(period,new Date("2026-12-31"))).toBe("scheduled");
  expect(periodState(period,period.startsAt)).toBe("paid_active");
  expect(periodState(period,period.endsAt)).toBe("expired");
 });
 it("validates persisted amounts, date ranges and review fields",async()=>{
  await expect(new SubscriptionPlan({...terms,nameKey:"standard",createdBy:id}).validate()).resolves.toBeUndefined();
  await expect(new SubscriptionPlan({...terms,monthly:1.5,nameKey:"standard",createdBy:id}).validate()).rejects.toThrow();
  const plan={...terms,planId:id};
  const payment={organizationId:id,plan,cycle:"monthly",amountPaise:99999,method:"upi",reference:"ABC-123",paidAt:new Date(),submittedBy:id};
  await expect(new SubscriptionPayment(payment).validate()).resolves.toBeUndefined();
  await expect(new SubscriptionPayment({...payment,amountPaise:1}).validate()).rejects.toThrow();
  await expect(new SubscriptionPayment({...payment,status:"approved"}).validate()).rejects.toThrow();
  const period={organizationId:id,kind:"paid",plan,cycle:"monthly",paymentId:id,startsAt:new Date("2027-01-01"),endsAt:new Date("2027-02-01"),createdBy:id};
  await expect(new SubscriptionPeriod(period).validate()).resolves.toBeUndefined();
  await expect(new SubscriptionPeriod({...period,paymentId:null}).validate()).rejects.toThrow();
  await expect(new SubscriptionPeriod({...period,endsAt:period.startsAt}).validate()).rejects.toThrow();
 });
 it("declares unique pending, reference and trial/paid period constraints",()=>{
  expect(SubscriptionPayment.schema.indexes()).toContainEqual([{organizationId:1},expect.objectContaining({unique:true,partialFilterExpression:{status:"pending"}})]);
  expect(SubscriptionPeriod.schema.indexes()).toContainEqual([{organizationId:1,kind:1},expect.objectContaining({unique:true,partialFilterExpression:{kind:"trial"}})]);
  expect(SubscriptionPeriod.schema.indexes()).toContainEqual([{paymentId:1},expect.objectContaining({unique:true})]);
 });
 it("maintains bilingual key parity",()=>expect(Object.keys(en).sort()).toEqual(Object.keys(gu).sort()));
});
