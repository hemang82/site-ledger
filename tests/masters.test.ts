import {describe,it,expect,vi} from "vitest";
import {randomBytes} from "node:crypto";
import {Types} from "mongoose";
vi.mock("server-only",()=>({}));
import {profileInput,clientInput,siteInput,gstinChecksum,contractInput,dateOnlySchema,nameKey,searchPattern,siteCreateAllowed,memberActivationAllowed} from "../src/modules/masters/policy";
import {encryptAccount,decryptAccount,companyDataKey} from "../src/modules/masters/secret";
import {CompanyProfile,Client,Site} from "../src/modules/masters/models";
import en from "../src/messages/en.json";
import gu from "../src/messages/gu.json";
const org=new Types.ObjectId(),actor=new Types.ObjectId();
const orgId=String(org);
const dummyPan="ABCDE1234F",prefix="24"+dummyPan+"1Z";
const gstin=Array.from("0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ").map(c=>prefix+c).find(gstinChecksum)!;
const profile={organizationId:orgId,revision:"0",legalName:"ડેમો કન્સ્ટ્રક્શન",proprietor:"",address:"Demo street",city:"Ahmedabad",district:"Ahmedabad",pincode:"380001",stateCode:"24",pan:dummyPan,gstin,udyam:"UDYAM-GJ-01-0000001",udyamCategory:"micro",signatory:"Demo Signatory",gstDefault:"18",bankAction:"keep"};
const client={organizationId:orgId,recordId:"",revision:"0",name:"Demo client",billingAddress:"Example address",stateCode:"24",pan:dummyPan,gstin,contactPerson:"",phone:"9999999999",email:"qa@example.invalid"};
const site={organizationId:orgId,recordId:"",revision:"0",name:"Demo site",location:"Example location",clientId:"",startDate:"2027-02-28",contractValue:"123456.78",status:"active",gstApplicable:"true"};
describe("Phase 4 master validation",()=>{
 it("accepts Gujarati firm names and rejects invalid PAN, GSTIN, state, PIN and UDYAM data",()=>{
  expect(gstinChecksum(gstin)).toBe(true);
  expect(profileInput.safeParse(profile).success).toBe(true);
  for(const invalid of [{pincode:"000000"},{stateCode:"27"},{pan:"ABCDE1234X"},{pan:"wrong"},{gstin:gstin.slice(0,-1)+"!"},{udyamCategory:""},{udyam:"wrong"}])expect(profileInput.safeParse({...profile,...invalid}).success).toBe(false);
 });
 it("normalizes tax identifiers, validates client contact info and allows optional tax fields",()=>{
  expect(clientInput.parse({...client,pan:dummyPan.toLowerCase(),gstin:gstin.toLowerCase()}).gstin).toBe(gstin);
  expect(clientInput.safeParse({...client,pan:"",gstin:"",phone:"",email:""}).success).toBe(true);
  for(const invalid of [{phone:"1234567890"},{email:"not-email"},{billingAddress:" "},{stateCode:"99"}])expect(clientInput.safeParse({...client,...invalid}).success).toBe(false);
 });
 it("stores contracts in integer paise, including zero, and rejects invalid numbers/dates",()=>{
  expect(siteInput.parse(site).contractValue).toBe(12345678);
  expect(contractInput.parse("0.00")).toBe(0);expect(contractInput.parse("")).toBeNull();
  expect(contractInput.parse("999999999999.99")).toBe(99999999999999);
  for(const v of ["-1","Infinity","1e3","1.001","1000000000000"])expect(contractInput.safeParse(v).success).toBe(false);
  for(const v of ["2027-02-29","2027-02-30","2027-13-01","bad"])expect(dateOnlySchema.safeParse(v).success).toBe(false);
  expect(dateOnlySchema.safeParse("2028-02-29").success).toBe(true);
  expect(siteInput.safeParse({...site,clientId:"bad"}).success).toBe(false);
 });
 it("generates normalized duplicate keys and literal safe search",()=>{
  expect(nameKey("  Demo   SITE ")).toBe("demo site");
  expect(new RegExp(searchPattern(".*[a]$"),"i").test(".*[a]$")).toBe(true);
  expect(new RegExp(searchPattern(".*")).test("other")).toBe(false);
 });
 it("requires sensible bank data on replacement, while normal profile setup needs no key",()=>{
  expect(profileInput.safeParse({...profile,bankAction:"replace",bankName:"Demo Bank",branch:"Main Branch",ifsc:"TEST0000001",accountNumber:"000000123456"}).success).toBe(true);
  expect(profileInput.safeParse({...profile,bankAction:"replace",bankName:"Demo Bank",branch:"Main Branch",ifsc:"INVALID",accountNumber:"12"}).success).toBe(false);
 });
 it("encrypts account numbers with tenant-bound authentication and rejects wrong keys",()=>{
  const key=randomBytes(32),account="000000123456",enc=encryptAccount(account,orgId,key);
  expect(enc).not.toContain(account);expect(decryptAccount(enc,orgId,key)).toBe(account);
  expect(()=>decryptAccount(enc,String(new Types.ObjectId()),key)).toThrow();
  expect(()=>decryptAccount(enc,orgId,randomBytes(32))).toThrow();
  expect(()=>companyDataKey("invalid")).toThrow();
 });
 it("enforces current-plan creation/activation capacity and preserves the undecided no-current-period policy",()=>{
  expect(siteCreateAllowed(null,999)).toBeNull();
  expect(siteCreateAllowed({features:["sites"],siteLimit:2},1)).toBeNull();
  expect(siteCreateAllowed({features:["sites"],siteLimit:2},2)).toBe("site_limit_reached");
  expect(siteCreateAllowed({features:["ledger"],siteLimit:2},0)).toBe("site_feature_unavailable");
  expect(memberActivationAllowed({userLimit:1},1)).toBe(false);
  expect(memberActivationAllowed(null,100)).toBe(true);
 });
 it("validates database records and declares tenant-scoped unique constraints",async()=>{
  const p=profileInput.parse(profile);
  await expect(new CompanyProfile({...p,organizationId:org,revision:1,updatedBy:actor}).validate()).resolves.toBeUndefined();
  await expect(new CompanyProfile({...p,organizationId:org,pincode:"wrong",revision:1,updatedBy:actor}).validate()).rejects.toThrow();
  const c=clientInput.parse(client);
  await expect(new Client({...c,organizationId:org,revision:1,nameKey:nameKey(c.name),createdBy:actor,updatedBy:actor}).validate()).resolves.toBeUndefined();
  const s=siteInput.parse(site),values={organizationId:org,name:s.name,nameKey:nameKey(s.name),location:s.location,startDate:s.startDate,contractValuePaise:s.contractValue,status:s.status,gstApplicable:s.gstApplicable,createdBy:actor,updatedBy:actor};
  await expect(new Site(values).validate()).resolves.toBeUndefined();
  await expect(new Site({...values,contractValuePaise:1.5}).validate()).rejects.toThrow();
  expect(Site.schema.indexes()).toContainEqual([{organizationId:1,nameKey:1},expect.objectContaining({unique:true})]);
  expect(Client.schema.indexes()).toContainEqual([{organizationId:1,nameKey:1},expect.objectContaining({unique:true})]);
  expect(CompanyProfile.schema.indexes()).toContainEqual([{organizationId:1},expect.objectContaining({unique:true})]);
 });
 it("keeps all new EN/GU keys in parity",()=>expect(Object.keys(en).sort()).toEqual(Object.keys(gu).sort()));
});
