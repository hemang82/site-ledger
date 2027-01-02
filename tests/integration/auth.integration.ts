import {afterAll,beforeAll,describe,expect,it,vi} from "vitest";
import mongoose from "mongoose";
import {randomBytes,randomUUID} from "node:crypto";

const state=vi.hoisted(()=>({
 jar:new Map<string,string>(),
 mail:new Map<string,string>()
}));
vi.mock("server-only",()=>({}));
vi.mock("next/headers",()=>({cookies:async()=>({
 get:(key:string)=>state.jar.has(key)?{value:state.jar.get(key)}:undefined,
 set:(key:string,value:string)=>state.jar.set(key,value),delete:(key:string)=>state.jar.delete(key),
})}));
vi.mock("next/navigation",()=>({redirect:(path:string)=>{throw new Error("REDIRECT "+path);}}));
vi.mock("next/cache",()=>({revalidatePath:()=>{}}));
// Only framework context and outbound mail are simulated. ALL persistence uses real MongoDB.
vi.mock("@/modules/auth/mail",()=>({
 mailConfigured:()=>true,
 sendVerification:async(email:string,token:string)=>{state.mail.set("verify:"+email,token);},
 sendAccountLink:async(email:string,token:string,kind:string)=>{state.mail.set(kind+":"+email,token);},
}));
import {connectDB} from "@/lib/db";
import {CompanyProfile,Client,Site} from "@/modules/masters/models";
import {saveCompanyProfile,saveClient,saveSite,setClientArchived,setSiteArchived} from "@/modules/masters/actions";
import {Attendance} from "@/modules/attendance/models";
import {saveAttendance,bulkAttendance} from "@/modules/attendance/actions";
import {dailyAttendance,attendanceReport} from "@/modules/attendance/read";
import {canListAttendance} from "@/modules/attendance/access";
import {wagePaise} from "@/modules/attendance/policy";
import {attendanceCsv} from "@/modules/attendance/report";
import en from "@/messages/en.json";
import {Worker,WorkerTrade,Contractor} from "@/modules/labor/models";
import {saveWorker,setWorkerActive,saveTrade,saveContractor,setTradeArchived,setContractorArchived} from "@/modules/labor/actions";
import {canListWorkers,workerScope} from "@/modules/labor/access";
import {canListSites,siteScope} from "@/modules/masters/access";
import {decryptAccount} from "@/modules/masters/secret";
import {adminRecord,insertAdmin,checkFirstAdmin} from "../../scripts/admin-setup-core.mjs";
import {checkRelationships} from "@/lib/database-integrity.mjs";
import {User,Organization,Membership,Role,Session,Verification,Invitation,Audit,ensureAuthIndexes} from "@/modules/auth/models";
import {OwnerInvite,PlatformAudit,ensurePlatformIndexes} from "@/modules/platform/models";
import {register,verifyEmail,login,resendVerification,logout} from "@/modules/auth/actions";
import {requestReset,resetPassword} from "@/modules/auth/recovery";
import {getViewer,requireTenant,hasPermission} from "@/modules/auth/session";
import {saveRole} from "@/modules/access/actions";
import {inviteMember,acceptInvitation,updateMember} from "@/modules/access/team-actions";
import {inviteCompanyOwner,acceptOwnerInvite} from "@/modules/platform/onboarding";
import {SubscriptionPlan,SubscriptionPayment,SubscriptionPeriod} from "@/modules/billing/models";
import {savePlan,togglePlan,startTrial,submitOwnerPayment,submitAdminPayment,reviewPayment} from "@/modules/billing/actions";
import {updateCompany} from "@/modules/platform/company-actions";
import {indiaToday} from "@/modules/billing/read";
import {periodEnd,periodState} from "@/modules/billing/policy";
import {adminLogin} from "@/modules/platform/admin-auth";
import {requirePlatformAdmin} from "@/modules/platform/guard";
import {hashPassword,digestToken,verifyPassword} from "@/modules/auth/crypto";
import {decodeBase32,totpAt} from "@/modules/platform/mfa";
const pw="integration-only-password-123";
const emailA="qa-owner-a@example.invalid",emailB="qa-owner-b@example.invalid",emailStaff="qa-staff@example.invalid";
const form=(values:Record<string,string|string[]>)=>{
 const data=new FormData();
 for(const [key,value] of Object.entries(values))for(const v of Array.isArray(value)?value:[value])data.append(key,v);
 return data;
};
async function redirectTo(promise:Promise<string>,target:string){await expect(promise).rejects.toThrow("REDIRECT "+target);}
async function createOwner(email:string,company:string){
 const registration=form({name:"Demo Owner",company,email,password:pw});
 expect(await register("",registration)).toBe("check_email");
 const user=await User.findOne({email}).orFail();
 const org=await Organization.findOne({ownerId:user._id}).orFail();
 expect(await Membership.countDocuments({organizationId:org._id,userId:user._id,siteAccess:"all"})).toBe(1);
 expect(await Verification.countDocuments({userId:user._id})).toBe(1);
 const storedUser=await User.collection.findOne({_id:user._id});
 expect(storedUser?.passwordHash).not.toBe(pw);
 expect(await verifyPassword(pw,storedUser!.passwordHash)).toBe(true);
 expect(storedUser?.email).toBe(email);
 expect(storedUser?.name).toBe("Demo Owner");
 expect(org.name).toBe(company);
 expect(org.status).toBe("pending");
 const token=state.mail.get("verify:"+email)!;
 expect((await Verification.collection.findOne({userId:user._id}))?.tokenHash).toBe(digestToken(token));
 expect(await verifyEmail("",form({token,password:"wrong"}))).toBe("invalid_login");
 await redirectTo(verifyEmail("",form({token,password:pw})),"/login?verified=1");
 expect(await verifyEmail("",form({token,password:pw}))).toBe("invalid_token");
 await redirectTo(login("",form({email,password:pw})),"/workspace");
 expect((await Session.collection.findOne({userId:user._id}))?.tokenHash).toBe(digestToken(state.jar.get("siteledger_session")!));
 expect((await User.findById(user._id))?.verifiedAt).toBeInstanceOf(Date);
 expect(await Verification.countDocuments({userId:user._id})).toBe(0);
 return {user,org};
}
beforeAll(async()=>{
 const uri=process.env.SITELEDGER_TEST_MONGODB_URI;
 if(!uri)throw new Error("Set SITELEDGER_TEST_MONGODB_URI to a dedicated, empty test replica set. No writes attempted.");
 // Never write to a default, dev or production database; refuse any non-empty test DB.
 const client=new mongoose.mongo.MongoClient(uri,{serverSelectionTimeoutMS:5000});
 try{
  await client.connect();
  const hello=await client.db("admin").command({hello:1});
  if(!hello.setName&&hello.msg!=="isdbgrid")throw new Error("Integration testing requires transaction support.");
  if((await client.db("siteledger_test").listCollections().toArray()).length)throw new Error("siteledger_test must be empty. Use a fresh isolated test environment.");
 }finally{await client.close();}
 process.env.MONGODB_URI=uri;
 process.env.MONGODB_DB_NAME="siteledger_test";
 await connectDB();
 await ensureAuthIndexes();await ensurePlatformIndexes();
});
afterAll(async()=>{await mongoose.disconnect();});

describe("Phase 2 actual server actions + real MongoDB",()=>{
 it("validates writes, transactions, unique indexes, tenant boundaries, MFA and relationships (email opt-in)",async()=>{
  process.env.EMAIL_AUTH_ENABLED="true";
  expect(await register("",form({name:"x",company:"x",email:"bad",password:"bad"}))).toBe("invalid_registration");
  expect(await User.countDocuments()).toBe(0);
  expect(await Organization.countDocuments()).toBe(0);
  expect(await Membership.countDocuments()).toBe(0);
  await expect(User.create({name:"X",email:"invalid",passwordHash:"raw-password"})).rejects.toMatchObject({name:"ValidationError"});
  expect(await User.countDocuments()).toBe(0);
  console.log("PASS invalid input creates no records");
  // Verify actual MongoDB indexes, not just the schema declarations.
  expect(await User.collection.indexes()).toEqual(expect.arrayContaining([expect.objectContaining({key:{email:1},unique:true})]));
  expect(await Organization.collection.indexes()).toEqual(expect.arrayContaining([expect.objectContaining({key:{ownerId:1},unique:true})]));
  expect(await Membership.collection.indexes()).toEqual(expect.arrayContaining([expect.objectContaining({key:{organizationId:1,userId:1},unique:true})]));
  expect(await Role.collection.indexes()).toEqual(expect.arrayContaining([expect.objectContaining({key:{organizationId:1,name:1},unique:true})]));
  expect(await Session.collection.indexes()).toEqual(expect.arrayContaining([expect.objectContaining({key:{expiresAt:1},expireAfterSeconds:0})]));
  console.log("PASS live unique, compound and TTL indexes");
  const a=await createOwner(emailA,"Demo Company A");
  const cookieA=state.jar.get("siteledger_session")!;
  console.log("PASS registration, actual read-back, hashed credentials and email-token consumption (SMTP simulated)");
  expect(await register("",form({name:"Duplicate",company:"Duplicate Company",email:emailA,password:pw}))).toBe("check_email");
  expect(await Organization.countDocuments({ownerId:a.user._id})).toBe(1);
  await expect(Organization.create({ownerId:a.user._id,name:"Another Company"})).rejects.toMatchObject({code:11000});
  await expect(Membership.create({userId:a.user._id,organizationId:a.org._id})).rejects.toMatchObject({code:11000});
  await expect(mongoose.connection.transaction(async session=>{
   await User.create([{name:"Rollback User",email:"rollback@example.invalid",passwordHash:await hashPassword(pw)}],{session});
   throw new Error("intentional rollback");
  })).rejects.toThrow("intentional rollback");
  expect(await User.exists({email:"rollback@example.invalid"})).toBeNull();
  console.log("PASS duplicate protection and transaction rollback");
  const orgA=String(a.org._id);
  expect(await saveRole("",form({organizationId:orgA,roleId:"",name:"Supervisor",permissions:["company.manage"]}))).toBe("role_error");
  expect(await saveRole("",form({organizationId:orgA,roleId:"",name:"Supervisor",permissions:["sites.view","team.view"]}))).toBe("role_created");
  const roleA=await Role.findOne({organizationId:a.org._id,name:"Supervisor"}).orFail();
  expect(await saveRole("",form({organizationId:orgA,roleId:"",name:"Supervisor",permissions:["sites.view"]}))).toBe("role_error");
  state.jar.clear();
  const b=await createOwner(emailB,"Demo Company B");
  const orgB=String(b.org._id);
  expect(await saveRole("",form({organizationId:orgB,roleId:"",name:"Supervisor",permissions:["sites.view"]}))).toBe("role_created");
  const roleB=await Role.findOne({organizationId:b.org._id,name:"Supervisor"}).orFail();
  await expect(requireTenant(orgA)).rejects.toThrow("REDIRECT /no-access");
  expect(await saveRole("",form({organizationId:orgB,roleId:String(roleA._id),name:"Stolen Role",permissions:["sites.view"]}))).toBe("role_error");
  expect(await inviteMember("",form({organizationId:orgB,email:emailStaff,roleId:String(roleA._id)}))).toBe("team_error");
  expect((await Role.findById(roleA._id))?.name).toBe("Supervisor");
  expect(await Invitation.countDocuments({organizationId:b.org._id,email:emailStaff})).toBe(0);
  console.log("PASS cross-company role update and invitation blocked");
  expect(await inviteMember("",form({organizationId:orgB,email:emailStaff,roleId:String(roleB._id)}))).toBe("invitation_sent");
  expect(await Invitation.countDocuments({organizationId:b.org._id,email:emailStaff})).toBe(1);
  state.jar.clear();
  const invitation=state.mail.get("invite:"+emailStaff)!;
  await redirectTo(acceptInvitation("",form({token:invitation,name:"Demo Staff",password:pw})),"/workspace");
  expect(await acceptInvitation("",form({token:invitation,name:"Demo Staff",password:pw}))).toBe("invalid_token");
  const staff=await User.findOne({email:emailStaff}).orFail();
  expect(await Membership.countDocuments({organizationId:b.org._id,roleId:roleB._id,userId:staff._id})).toBe(1);
  const staffContext=await requireTenant();
  expect(hasPermission(staffContext,"sites.view")).toBe(true);
  expect(hasPermission(staffContext,"ledger.post")).toBe(false);
  expect(await saveRole("",form({organizationId:orgB,roleId:"",name:"Forbidden",permissions:["sites.view"]}))).toBe("role_error");
  await expect(requirePlatformAdmin()).rejects.toThrow("REDIRECT /no-access");
  console.log("PASS invited staff persisted with correct company and permissions");
  const staffSession=state.jar.get("siteledger_session")!;
  expect(await requestReset("",form({email:emailStaff}))).toBe("reset_sent");
  const resetToken=state.mail.get("reset:"+emailStaff)!;
  const nextPw="integration-new-password-456";
  await redirectTo(resetPassword("",form({token:resetToken,password:nextPw,confirm:nextPw})),"/login?reset=1");
  expect(await resetPassword("",form({token:resetToken,password:nextPw,confirm:nextPw}))).toBe("invalid_token");
  state.jar.set("siteledger_session",staffSession);
  expect(await getViewer()).toBeNull();
  expect(await login("",form({email:emailStaff,password:pw}))).toBe("invalid_login");
  await redirectTo(login("",form({email:emailStaff,password:nextPw})),"/workspace");
  state.jar.clear();
  await redirectTo(login("",form({email:emailB,password:pw})),"/workspace");
  const member=await Membership.findOne({organizationId:b.org._id,userId:staff._id}).orFail();
  expect(await updateMember("",form({organizationId:orgB,memberId:String(member._id),roleId:String(roleA._id),status:"active"}))).toBe("team_error");
  expect(await updateMember("",form({organizationId:orgB,memberId:String(member._id),roleId:String(roleB._id),status:"inactive"}))).toBe("team_saved");
  expect((await Membership.findById(member._id))?.status).toBe("inactive");
  console.log("PASS password reset invalidates old session and member status persists");
  state.jar.clear();state.jar.set("siteledger_session",cookieA);
  expect(String((await requireTenant()).organization._id)).toBe(orgA);
  expect(await Audit.countDocuments({organizationId:a.org._id})).toBeGreaterThan(0);
  state.jar.clear();
  let adminEmail="qa-admin@example.invalid";const mfaSeed="GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ",key=randomBytes(32);
  process.env.ADMIN_MFA_ENCRYPTION_KEY=key.toString("base64");
  // Exercise the actual new operator bootstrap path against the disposable database.
  const client=mongoose.connection.getClient();
  const record=adminRecord({email:adminEmail,password:pw,seed:mfaSeed,key:key.toString("base64")});
  await expect(insertAdmin(client,"siteledger_test",adminRecord({email:emailA,password:pw,seed:mfaSeed,key:key.toString("base64")}),{firstOnly:true})).rejects.toThrow("already registered");
  const attempts=await Promise.allSettled([insertAdmin(client,"siteledger_test",record,{firstOnly:true}),insertAdmin(client,"siteledger_test",adminRecord({email:"qa-admin-race@example.invalid",password:pw,seed:mfaSeed,key:key.toString("base64")}),{firstOnly:true})]);
  expect(attempts.filter(a=>a.status==="fulfilled")).toHaveLength(1);
  expect(await User.countDocuments({platformRole:"super_admin"})).toBe(1);
  adminEmail=(await User.findOne({platformRole:"super_admin"}).orFail()).email;
  expect(await PlatformAudit.countDocuments({action:"admin.bootstrap"})).toBe(1);
  await expect(checkFirstAdmin(mongoose.connection.db!,adminEmail)).rejects.toThrow("already exists");
  expect((await User.findOne({email:emailA}))?.platformRole).toBe("user");
  console.log("PASS guided first administrator: concurrent attempts, existing user protection, atomic audit and real login");
  expect(await login("",form({email:adminEmail,password:pw}))).toBe("invalid_login");
  const code=totpAt(decodeBase32(mfaSeed),Math.floor(Date.now()/30000));
  await redirectTo(adminLogin("",form({email:adminEmail,password:pw,code})),"/admin");
  expect(await adminLogin("",form({email:adminEmail,password:pw,code}))).toBe("invalid_login");
  expect((await requirePlatformAdmin()).email).toBe(adminEmail);
  const ownerEmail="qa-owner-c@example.invalid";
  expect(await inviteCompanyOwner("",form({email:ownerEmail,company:"Demo Company C"}))).toBe("invitation_sent");
  expect(await OwnerInvite.countDocuments({email:ownerEmail})).toBe(1);
  const inviteToken=state.mail.get("owner_invite:"+ownerEmail)!;
  state.jar.clear();await redirectTo(acceptOwnerInvite("",form({token:inviteToken,name:"Demo Owner C",password:pw})),"/workspace");
  expect(await acceptOwnerInvite("",form({token:inviteToken,name:"Demo Owner C",password:pw}))).toBe("invalid_token");
  const c=await User.findOne({email:ownerEmail}).orFail();
  expect(await Organization.exists({ownerId:c._id,registrationSource:"admin"})).not.toBeNull();
  expect(await PlatformAudit.countDocuments()).toBeGreaterThanOrEqual(2);
  expect(await Session.countDocuments()).toBeGreaterThan(0);
  expect(await User.countDocuments()).toBe(5);
  expect(await Organization.countDocuments()).toBe(3);
  expect(await Membership.countDocuments()).toBe(4);
  expect(await Role.countDocuments()).toBe(2);
  console.log("PASS admin MFA, owner onboarding and final record counts: 5 users, 3 companies, 4 memberships, 2 roles");
  const results=await checkRelationships(mongoose.connection.db!);
  expect(Object.values(results).every(value=>value===0)).toBe(true);
  // Deliberately break only the synthetic test fixture, prove the checker catches it, and restore it.
  try {
   await Membership.collection.updateOne({_id:member._id},{$set:{roleId:roleA._id}});
   expect((await checkRelationships(mongoose.connection.db!))["organization_members.role_same_tenant"]).toBe(1);
  } finally {
   await Membership.collection.updateOne({_id:member._id},{$set:{roleId:roleB._id}});
  }
  expect(Object.values(await checkRelationships(mongoose.connection.db!)).every(value=>value===0)).toBe(true);
  console.log("PASS relationship integrity: all checks zero after synthetic corruption detection and restore");
 });
 it("registers, logs in and reaches the correct workspace with all email features disabled",async()=>{
  delete process.env.EMAIL_AUTH_ENABLED;
  delete process.env.SMTP_URL;
  delete process.env.MAIL_FROM;
  state.jar.clear();
  const emailsBefore=state.mail.size;
  const usersBefore=await User.countDocuments(),orgsBefore=await Organization.countDocuments();
  const testEmail="qa-no-mail@example.invalid";
  const details={name:"Password Owner",company:"No Mail Company",email:testEmail,password:pw};
  await redirectTo(register("",form(details)),"/login?registered=1");
  const user=await User.findOne({email:testEmail}).orFail();
  expect(user.verifiedAt).toBeFalsy();
  const org=await Organization.findOne({ownerId:user._id}).orFail();
  expect(await Membership.countDocuments({organizationId:org._id,userId:user._id,siteAccess:"all",status:"active"})).toBe(1);
  expect(await Verification.countDocuments({userId:user._id})).toBe(0);
  expect(state.mail.size).toBe(emailsBefore);
  expect(await User.countDocuments()).toBe(usersBefore+1);
  expect(await Organization.countDocuments()).toBe(orgsBefore+1);
  expect(await register("",form({...details,email:testEmail.toUpperCase()}))).toBe("account_exists");
  expect(await User.countDocuments()).toBe(usersBefore+1);
  expect(await login("",form({email:testEmail,password:"wrong"}))).toBe("invalid_login");
  await redirectTo(login("",form({email:testEmail,password:pw})),"/workspace");
  expect((await getViewer())?.email).toBe(testEmail);
  const ctx=await requireTenant();
  expect(String(ctx.organization._id)).toBe(String(org._id));
  expect(ctx.owner).toBe(true);
  expect(hasPermission(ctx,"roles.manage")).toBe(true);
  const other=await Organization.findOne({_id:{$ne:org._id}}).orFail();
  await expect(requireTenant(String(other._id))).rejects.toThrow("REDIRECT /no-access");
  await expect(requirePlatformAdmin()).rejects.toThrow("REDIRECT /no-access");
  expect(await saveRole("",form({organizationId:String(org._id),roleId:"",name:"No Mail Role",permissions:["sites.view"]}))).toBe("role_created");
  // Old links and email actions cannot be used while the feature is disabled.
  const legacyToken="a".repeat(43);
  await Verification.create({userId:user._id,tokenHash:digestToken(legacyToken),expiresAt:new Date(Date.now()+600000)});
  expect(await resendVerification("",form({email:testEmail}))).toBe("email_paused");
  expect(await verifyEmail("",form({token:legacyToken,password:pw}))).toBe("email_paused");
  expect(await requestReset("",form({email:testEmail}))).toBe("email_paused");
  expect(await resetPassword("",form({token:legacyToken,password:pw,confirm:pw}))).toBe("email_paused");
  expect(await inviteMember("",form({organizationId:String(org._id),email:"other@example.invalid",roleId:"bad"}))).toBe("email_paused");
  expect(await acceptInvitation("",form({token:legacyToken}))).toBe("email_paused");
  expect(await inviteCompanyOwner("",form({email:"other@example.invalid",company:"Other Company"}))).toBe("email_paused");
  expect(await acceptOwnerInvite("",form({token:legacyToken}))).toBe("email_paused");
  expect(state.mail.size).toBe(emailsBefore);
  expect((await User.findById(user._id))?.verifiedAt).toBeFalsy();
  await expect(logout()).rejects.toThrow("REDIRECT /login");
  expect(await getViewer()).toBeNull();
  // Account created under the old verify-required flow still logs in with its correct password.
  await redirectTo(login("",form({email:testEmail,password:pw})),"/workspace");
  expect(await Verification.countDocuments({userId:user._id})).toBe(1);
  await User.updateOne({_id:user._id},{$set:{status:"blocked"}});
  expect(await getViewer()).toBeNull();
  expect(await login("",form({email:testEmail,password:pw}))).toBe("invalid_login");
  await User.updateOne({_id:user._id},{$set:{status:"active"}});
  state.jar.clear();
  // Re-enabling email verification does not silently upgrade unverified identities.
  process.env.EMAIL_AUTH_ENABLED="true";
  expect(await login("",form({email:testEmail,password:pw}))).toBe("invalid_login");
  delete process.env.EMAIL_AUTH_ENABLED;
  expect(Object.values(await checkRelationships(mongoose.connection.db!)).every(value=>value===0)).toBe(true);
  console.log("PASS password-only registration, legacy unverified login, tenant role access, no mail calls, paused email actions and blocked-account protection");
 });

});

describe("Phase 3 SaaS billing on real MongoDB",()=>{
 it("enforces admin/owner boundaries, trial, review, snapshots, renewal, suspension and relational integrity",async()=>{
  delete process.env.EMAIL_AUTH_ENABLED;
  state.jar.clear();
  const adminEmail="qa-billing-admin@example.invalid",seed="GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ",key=randomBytes(32);
  process.env.ADMIN_MFA_ENCRYPTION_KEY=key.toString("base64");
  await insertAdmin(mongoose.connection.getClient(),"siteledger_test",adminRecord({email:adminEmail,password:pw,seed,key:key.toString("base64")}));
  await expect(insertAdmin(mongoose.connection.getClient(),"siteledger_test",adminRecord({email:adminEmail,password:pw,seed,key:key.toString("base64")}))).rejects.toThrow("Account exists");
  const code=totpAt(decodeBase32(seed),Math.floor(Date.now()/30000));
  await redirectTo(adminLogin("",form({email:adminEmail,password:pw,code})),"/admin");
  const adminCookie=state.jar.get("siteledger_session")!;
  const admin=()=>{state.jar.clear();state.jar.set("siteledger_session",adminCookie);};
  const aUser=await User.findOne({email:emailA}).orFail(),bUser=await User.findOne({email:emailB}).orFail();
  const a=await Organization.findOne({ownerId:aUser._id}).orFail(),b=await Organization.findOne({ownerId:bUser._id}).orFail();
  const aId=String(a._id),bId=String(b._id);
  const terms={planId:"",name:"Standard",monthly:"999.99",yearly:"9999.99",trialDays:"14",siteLimit:"5",userLimit:"10",features:["sites","ledger","workers","attendance"]};
  expect(await savePlan("",form({...terms,monthly:"1.001"}))).toBe("billing_invalid");
  expect(await SubscriptionPlan.countDocuments()).toBe(0);
  expect(await savePlan("",form(terms))).toBe("plan_saved");
  expect(await savePlan("",form({...terms,name:"standard"}))).toBe("plan_duplicate");
  const plan=await SubscriptionPlan.findOne({name:"Standard"}).orFail(),planId=String(plan._id);
  expect(plan.monthly).toBe(99999);
  expect(await startTrial("",form({organizationId:aId,planId,version:"1"}))).toBe("trial_started");
  expect(await startTrial("",form({organizationId:aId,planId,version:"1"}))).toBe("trial_unavailable");
  const trial=await SubscriptionPeriod.findOne({organizationId:aId,kind:"trial"}).orFail();
  expect(+trial.endsAt-+trial.startsAt).toBe(14*86400000);
  expect((await Organization.findById(aId))?.status).toBe("active");
  console.log("PASS plan validation and one-time configurable trial");
  state.jar.clear();await redirectTo(login("",form({email:emailA,password:pw})),"/workspace");
  const aCookie=state.jar.get("siteledger_session")!;
  await expect(savePlan("",form(terms))).rejects.toThrow("REDIRECT /no-access");
  await expect(updateCompany("",form({organizationId:bId}))).rejects.toThrow("REDIRECT /no-access");
  const pay={organizationId:aId,planId,version:"1",cycle:"monthly",amount:"999.99",method:"upi",reference:"QA-TXN-001",paidDate:indiaToday(),note:"External test payment"};
  await expect(submitOwnerPayment("",form({...pay,organizationId:bId}))).rejects.toThrow("REDIRECT /no-access");
  expect(await submitOwnerPayment("",form({...pay,amount:"0.01"}))).toBe("payment_price_changed");
  expect(await submitOwnerPayment("",form({...pay,paidDate:"2099-01-01"}))).toBe("billing_invalid");
  expect(await SubscriptionPayment.countDocuments()).toBe(0);
  // Concurrent requests must not create two pending payments for one organization.
  const submits=await Promise.all([submitOwnerPayment("",form(pay)),submitOwnerPayment("",form({...pay,reference:"QA-TXN-OTHER"}))]);
  expect(submits.filter(s=>s==="payment_submitted")).toHaveLength(1);
  const payment=await SubscriptionPayment.findOne({organizationId:aId,status:"pending"}).orFail();
  expect(payment.amountPaise).toBe(99999);expect(payment.plan.version).toBe(1);
  expect(await SubscriptionPayment.countDocuments({organizationId:aId})).toBe(1);
  await expect(reviewPayment("",form({paymentId:String(payment._id),decision:"approved",note:"Confirmed"}))).rejects.toThrow("REDIRECT /no-access");
  admin();
  expect(await submitAdminPayment("",form({...pay,organizationId:bId,reference:payment.reference}))).toBe("payment_duplicate");
  expect(await savePlan("",form({...terms,planId,version:"1",monthly:"1299.99"}))).toBe("plan_saved");
  expect(await savePlan("",form({...terms,planId,version:"1"}))).toBe("billing_conflict");
  expect((await SubscriptionPayment.findById(payment._id))?.plan.monthly).toBe(99999);
  const review=form({paymentId:String(payment._id),decision:"approved",note:"Verified external transfer"});
  const approvals=await Promise.all([reviewPayment("",review),reviewPayment("",review)]);
  expect(approvals.filter(r=>r==="payment_approved")).toHaveLength(1);
  const paid=await SubscriptionPeriod.findOne({paymentId:payment._id}).orFail();
  expect(+paid.startsAt).toBe(+trial.endsAt);
  expect(+paid.endsAt).toBe(+periodEnd(trial.endsAt,"monthly"));
  expect(paid.plan.monthly).toBe(99999);expect(paid.plan.version).toBe(1);
  expect(await SubscriptionPeriod.countDocuments({paymentId:payment._id})).toBe(1);
  expect(periodState(paid,paid.startsAt)).toBe("paid_active");
  expect(periodState(paid,paid.endsAt)).toBe("expired");
  console.log("PASS tenant boundaries, concurrent submission/approval, original price and scheduled paid period");
  const second={...pay,version:"2",amount:"1299.99",reference:"QA-TXN-002"};
  expect(await submitAdminPayment("",form({...second,organizationId:bId}))).toBe("payment_submitted");
  const rejected=await SubscriptionPayment.findOne({organizationId:bId,status:"pending"}).orFail();
  expect(await reviewPayment("",form({paymentId:String(rejected._id),decision:"rejected",note:"No payment received"}))).toBe("payment_rejected");
  expect(await SubscriptionPeriod.countDocuments({organizationId:bId})).toBe(0);
  // Rejected reference may be submitted again for a corrected review; approved references may not.
  expect(await submitAdminPayment("",form({...second,organizationId:bId}))).toBe("payment_submitted");
  const pending=await SubscriptionPayment.findOne({organizationId:bId,status:"pending"}).orFail();
  const companyForm={organizationId:bId,name:b.name,previousName:b.name,previousStatus:"pending",status:"suspended",reason:"QA suspension"};
  expect(await updateCompany("",form(companyForm))).toBe("company_saved");
  expect(await reviewPayment("",form({paymentId:String(pending._id),decision:"approved",note:"Verified transfer"}))).toBe("billing_conflict");
  expect((await SubscriptionPayment.findById(pending._id))?.status).toBe("pending");
  state.jar.clear();await redirectTo(login("",form({email:emailB,password:pw})),"/workspace");
  await expect(requireTenant(bId)).rejects.toThrow("REDIRECT /no-access");
  admin();
  expect(await updateCompany("",form({...companyForm,previousStatus:"suspended",status:"pending"}))).toBe("company_saved");
  expect(await reviewPayment("",form({paymentId:String(pending._id),decision:"approved",note:"Verified transfer"}))).toBe("payment_approved");
  expect((await Organization.findById(bId))?.status).toBe("active");
  expect(await submitAdminPayment("",form({...second,reference:"QA-TXN-003"}))).toBe("payment_submitted");
  const renewal=await SubscriptionPayment.findOne({organizationId:aId,status:"pending"}).orFail();
  // Existing pending payments remain reviewable even after a plan is archived.
  expect(await togglePlan("",form({planId,version:"2",active:"false"}))).toBe("plan_saved");
  expect(await reviewPayment("",form({paymentId:String(renewal._id),decision:"approved",note:"Verified renewal"}))).toBe("payment_approved");
  const next=await SubscriptionPeriod.findOne({paymentId:renewal._id}).orFail();
  expect(+next.startsAt).toBe(+paid.endsAt);expect(next.plan.version).toBe(2);
  expect(await submitAdminPayment("",form({...second,reference:"QA-TXN-004"}))).toBe("payment_price_changed");
  expect(await togglePlan("",form({planId,version:"3",active:"true"}))).toBe("plan_saved");
  state.jar.clear();state.jar.set("siteledger_session",aCookie);
  expect((await requireTenant(aId)).owner).toBe(true);
  expect(await PlatformAudit.countDocuments({action:{$in:["payment.approved","subscription.trial","company.update"]}})).toBeGreaterThanOrEqual(6);
  const relations=await checkRelationships(mongoose.connection.db!);
  expect(Object.values(relations).every(v=>v===0),JSON.stringify(relations)).toBe(true);
  console.log("PASS rejection, corrected reference, suspension, restoration, archived-plan protection, renewal and all billing relationships");
  state.jar.clear();
 });
});

describe("Phase 4 actual company/client/site masters",()=>{
 it("persists tenant-scoped masters, encrypts bank data, enforces capacity and assigned site access",async()=>{
  delete process.env.EMAIL_AUTH_ENABLED;
  const aUser=await User.findOne({email:emailA}).orFail(),bUser=await User.findOne({email:emailB}).orFail();
  const a=await Organization.findOne({ownerId:aUser._id}).orFail(),b=await Organization.findOne({ownerId:bUser._id}).orFail();
  const aId=String(a._id),bId=String(b._id),account="000000123456";
  const loginAs=async(email:string,password=pw)=>{state.jar.clear();await redirectTo(login("",form({email,password})),"/workspace");};
  await loginAs(emailA);
  const profile={organizationId:aId,revision:"0",legalName:"QA Firm A",proprietor:"Demo Owner",address:"Test address",city:"Ahmedabad",district:"Ahmedabad",pincode:"380001",stateCode:"24",pan:"",gstin:"",udyam:"",udyamCategory:"",signatory:"Demo Signatory",gstDefault:"18",bankAction:"keep"};
  expect(await saveCompanyProfile("",form({...profile,pincode:"123"}))).toBe("invalid_pincode");
  expect(await saveCompanyProfile("",form({...profile,organizationId:bId}))).toBe("no_access");
  expect(await CompanyProfile.countDocuments()).toBe(0);
  delete process.env.COMPANY_DATA_ENCRYPTION_KEY;
  const bank={bankAction:"replace",bankName:"QA Bank",branch:"QA Branch",ifsc:"TEST0000001",accountNumber:account};
  expect(await saveCompanyProfile("",form({...profile,...bank}))).toBe("company_key_required");
  process.env.COMPANY_DATA_ENCRYPTION_KEY=randomBytes(32).toString("base64");
  expect(await saveCompanyProfile("",form({...profile,...bank}))).toBe("profile_saved");
  const saved=await CompanyProfile.findOne({organizationId:aId}).orFail();
  expect(saved.bankLast4).toBe("3456");expect(saved.bankAccountEncrypted).toBeUndefined();
  const protectedRecord=await CompanyProfile.findOne({organizationId:aId}).select("+bankAccountEncrypted").orFail();
  expect(protectedRecord.bankAccountEncrypted).not.toContain(account);
  expect(decryptAccount(protectedRecord.bankAccountEncrypted!,aId)).toBe(account);
  expect(await saveCompanyProfile("",form({...profile,revision:"0"}))).toBe("master_conflict");
  expect(await saveCompanyProfile("",form({...profile,revision:"1",legalName:"QA Firm A Updated"}))).toBe("profile_saved");
  const savedAgain=await CompanyProfile.findOne({organizationId:aId}).select("+bankAccountEncrypted").orFail();
  expect(savedAgain.revision).toBe(2);expect(savedAgain.bankAccountEncrypted).toBe(protectedRecord.bankAccountEncrypted);
  const audit=await Audit.find({organizationId:aId,action:/^company_profile\./}).lean();
  expect(JSON.stringify(audit)).not.toContain(account);
  console.log("PASS company profile input, owner isolation, encrypted bank and redacted audit");
  const clientForm={organizationId:aId,recordId:"",revision:"0",name:"QA Client A",billingAddress:"Test billing address",stateCode:"24",pan:"",gstin:"",contactPerson:"QA contact",phone:"9999999999",email:"qa-client@example.invalid"};
  expect(await saveClient("",form({...clientForm,phone:"123"}))).toBe("invalid_mobile");
  expect(await saveClient("",form(clientForm))).toBe("client_saved");
  expect(await saveClient("",form({...clientForm,name:" qa   CLIENT a "}))).toBe("master_duplicate");
  const clientA=await Client.findOne({organizationId:aId}).orFail();
  expect(await saveClient("",form({...clientForm,recordId:String(clientA._id),revision:"1",phone:"8888888888"}))).toBe("client_saved");
  expect(await saveClient("",form({...clientForm,recordId:String(clientA._id),revision:"1"}))).toBe("master_conflict");
  const siteForm={organizationId:aId,recordId:"",revision:"0",name:"QA Site A1",location:"QA test location",clientId:String(clientA._id),startDate:"2027-02-28",contractValue:"123456.78",status:"active",gstApplicable:"true"};
  expect(await saveSite("",form({...siteForm,startDate:"2027-02-30"}))).toBe("invalid_site_date");
  expect(await saveSite("",form(siteForm))).toBe("site_saved");
  const siteA=await Site.findOne({organizationId:aId,name:"QA Site A1"}).orFail();
  expect(siteA.contractValuePaise).toBe(12345678);
  expect(String(siteA.clientId)).toBe(String(clientA._id));
  expect(await setClientArchived("",form({organizationId:aId,recordId:String(clientA._id),revision:"2",archived:"true"}))).toBe("client_saved");
  expect(await saveSite("",form({...siteForm,name:"QA Invalid Site"}))).toBe("client_unavailable");
  // Historical site links survive client archive; current link can be retained.
  expect(await saveSite("",form({...siteForm,recordId:String(siteA._id),revision:"1",location:"Updated test location"}))).toBe("site_saved");
  expect(await setClientArchived("",form({organizationId:aId,recordId:String(clientA._id),revision:"3",archived:"false"}))).toBe("client_saved");
  for(let i=2;i<=5;i++)expect(await saveSite("",form({...siteForm,name:"QA Site A"+i,clientId:""}))).toBe("site_saved");
  expect(await saveSite("",form({...siteForm,name:"QA Site over limit"}))).toBe("site_limit_reached");
  expect(await setSiteArchived("",form({organizationId:aId,recordId:String(siteA._id),revision:"2",archived:"true"}))).toBe("site_saved");
  const competing=await Promise.all([saveSite("",form({...siteForm,name:"QA Site A6"})),saveSite("",form({...siteForm,name:"QA Site A7"}))]);
  expect(competing.filter(r=>r==="site_saved")).toHaveLength(1);
  expect(competing.filter(r=>r==="site_limit_reached")).toHaveLength(1);
  expect(await setSiteArchived("",form({organizationId:aId,recordId:String(siteA._id),revision:"3",archived:"false"}))).toBe("site_limit_reached");
  expect(await Site.countDocuments({organizationId:aId,archived:false})).toBe(5);
  console.log("PASS client/site persistence, duplicate/stale validation, archived history, exact contract value and concurrent site quota");
  await loginAs(emailB);
  expect(await saveCompanyProfile("",form({...profile,organizationId:aId,revision:"2"}))).toBe("no_access");
  expect(await saveClient("",form({...clientForm,organizationId:bId,recordId:String(clientA._id),revision:"4"}))).toBe("master_conflict");
  expect(await saveSite("",form({...siteForm,organizationId:bId,name:"Cross client"}))).toBe("client_unavailable");
  expect(await saveClient("",form({...clientForm,organizationId:bId,name:"QA Client B"}))).toBe("client_saved");
  const clientB=await Client.findOne({organizationId:bId,name:"QA Client B"}).orFail();
  const siteBForm={...siteForm,organizationId:bId,clientId:String(clientB._id),name:"QA Assigned Site B1"};
  expect(await saveSite("",form(siteBForm))).toBe("site_saved");
  expect(await saveSite("",form({...siteBForm,name:"QA Hidden Site B2"}))).toBe("site_saved");
  const b1=await Site.findOne({organizationId:bId,name:"QA Assigned Site B1"}).orFail(),b2=await Site.findOne({organizationId:bId,name:"QA Hidden Site B2"}).orFail();
  const staff=await User.findOne({email:emailStaff}).orFail();
  const member=await Membership.findOne({organizationId:bId,userId:staff._id}).orFail();
  expect(await saveRole("",form({organizationId:bId,roleId:String(member.roleId),name:"Supervisor",permissions:["sites.view","sites.update","sites.create","sites.archive","clients.view","clients.update"]}))).toBe("role_saved");
  const assignment={organizationId:bId,memberId:String(member._id),roleId:String(member.roleId),status:"active",siteAccess:"assigned",assignedSiteIds:[String(b1._id)]};
  expect(await updateMember("",form({...assignment,assignedSiteIds:[String(siteA._id)]}))).toBe("site_assignment_invalid");
  // Fill the current plan's ten-user quota with synthetic, valid membership records.
  const fixtureHash=await hashPassword(pw);
  const quotaUsers=await User.create(Array.from({length:9},(_,i)=>({name:"QA Quota User "+i,email:"qa-quota-"+i+"@example.invalid",passwordHash:fixtureHash})));
  const quotaMembers=await Membership.create(quotaUsers.map(u=>({organizationId:bId,userId:u._id,roleId:member.roleId,siteAccess:"assigned" as const,status:"active" as const})));
  expect(await Membership.countDocuments({organizationId:bId,status:"active"})).toBe(10);
  expect(await updateMember("",form(assignment))).toBe("user_limit_reached");
  expect(await updateMember("",form({organizationId:bId,memberId:String(quotaMembers[0]._id),roleId:String(member.roleId),status:"inactive",siteAccess:"assigned",assignedSiteIds:[]}))).toBe("team_saved");
  expect(await updateMember("",form(assignment))).toBe("team_saved");
  console.log("PASS active member limit on reactivation");
  await loginAs(emailStaff,"integration-new-password-456");
  const ctx=await requireTenant();
  expect(canListSites(ctx)).toBe(true);
  expect(hasPermission(ctx,"sites.view",String(b1._id))).toBe(true);
  expect(hasPermission(ctx,"sites.view",String(b2._id))).toBe(false);
  expect(hasPermission(ctx,"clients.view")).toBe(false);
  expect((await Site.find(siteScope(ctx)).lean()).map(s=>String(s._id))).toEqual([String(b1._id)]);
  expect(await saveSite("",form({...siteBForm,name:"Unauthorized new site"}))).toBe("no_access");
  expect(await saveSite("",form({...siteBForm,recordId:String(b2._id),revision:"1",name:"Unauthorized update"}))).toBe("no_access");
  expect(await saveSite("",form({...siteBForm,recordId:String(b1._id),revision:"1",clientId:""}))).toBe("no_access");
  expect(await saveSite("",form({...siteBForm,recordId:String(b1._id),revision:"1",location:"Authorized scoped update"}))).toBe("site_saved");
  expect(await setSiteArchived("",form({organizationId:bId,recordId:String(b2._id),revision:"1",archived:"true"}))).toBe("no_access");
  expect(await setSiteArchived("",form({organizationId:bId,recordId:String(b1._id),revision:"2",archived:"true"}))).toBe("site_saved");
  expect(await setSiteArchived("",form({organizationId:bId,recordId:String(b1._id),revision:"3",archived:"false"}))).toBe("site_saved");
  expect(await saveClient("",form({...clientForm,organizationId:bId,recordId:String(clientB._id),revision:"1"}))).toBe("no_access");
  expect(await saveCompanyProfile("",form({...profile,organizationId:bId}))).toBe("no_access");
  await expect(requireTenant(aId)).rejects.toThrow("REDIRECT /no-access");
  const results=await checkRelationships(mongoose.connection.db!);
  expect(Object.values(results).every(v=>v===0),JSON.stringify(results)).toBe(true);
  // Prove the integrity checker detects deliberately corrupted synthetic links.
  try{
   await Site.collection.updateOne({_id:b1._id},{$set:{clientId:clientA._id}});
   expect((await checkRelationships(mongoose.connection.db!))["sites.client_same_tenant"]).toBe(1);
   await Membership.collection.updateOne({_id:member._id},{$set:{assignedSiteIds:[siteA._id]}});
   expect((await checkRelationships(mongoose.connection.db!))["organization_members.assigned_site_same_tenant"]).toBe(1);
  }finally{
   await Site.collection.updateOne({_id:b1._id},{$set:{clientId:clientB._id}});
   await Membership.collection.updateOne({_id:member._id},{$set:{assignedSiteIds:[b1._id]}});
  }
  expect(Object.values(await checkRelationships(mongoose.connection.db!)).every(v=>v===0)).toBe(true);
  console.log("PASS cross-company client links, assigned staff authorization and corruption detection/restoration");
  state.jar.clear();
 });
});

describe("Phase 5 actual worker, trade and contractor masters",()=>{
 it("persists precise rate and opening balance, respects plan, validates links and prevents unauthorized transfer or archival",async()=>{
  delete process.env.EMAIL_AUTH_ENABLED;
  const aUser=await User.findOne({email:emailA}).orFail(),bUser=await User.findOne({email:emailB}).orFail(),staff=await User.findOne({email:emailStaff}).orFail();
  const a=await Organization.findOne({ownerId:aUser._id}).orFail(),b=await Organization.findOne({ownerId:bUser._id}).orFail();
  const aId=String(a._id),bId=String(b._id);
  const a2=await Site.findOne({organizationId:aId,name:"QA Site A2"}).orFail(),a3=await Site.findOne({organizationId:aId,name:"QA Site A3"}).orFail(),b1=await Site.findOne({organizationId:bId,name:"QA Assigned Site B1"}).orFail(),b2=await Site.findOne({organizationId:bId,name:"QA Hidden Site B2"}).orFail();
  const loginAs=async(email:string,password=pw)=>{state.jar.clear();await redirectTo(login("",form({email,password})),"/workspace");};
  await loginAs(emailA);
  const tradeForm={organizationId:aId,recordId:"",revision:"0",name:"QA Scaffolding"},contractForm={organizationId:aId,recordId:"",revision:"0",name:"QA Contractor A",phone:"9876543210",contactPerson:"QA Supervisor",notes:"QA"};
  expect(await saveTrade("",form({...tradeForm,name:"Mason"}))).toBe("master_invalid");
  expect(await saveContractor("",form({...contractForm,phone:"123"}))).toBe("invalid_mobile");
  // Exercise a real current plan without the workers feature; restore the isolated fixture before other tests.
  const now=new Date(),period=await SubscriptionPeriod.findOne({organizationId:aId,startsAt:{$lte:now},endsAt:{$gt:now}}).orFail();
  try{
   await SubscriptionPeriod.collection.updateOne({_id:period._id},{$set:{"plan.features":["sites","ledger"]}});
   expect(await saveTrade("",form(tradeForm))).toBe("worker_feature_unavailable");
   expect(await WorkerTrade.countDocuments({organizationId:aId})).toBe(0);
  }finally{await SubscriptionPeriod.collection.updateOne({_id:period._id},{$set:{"plan.features":period.plan.features}});}
  expect(await saveTrade("",form(tradeForm))).toBe("trade_saved");
  expect(await saveTrade("",form({...tradeForm,name:" qa  SCAFFOLDING "}))).toBe("master_duplicate");
  expect(await saveContractor("",form(contractForm))).toBe("contractor_saved");
  expect(await saveContractor("",form({...contractForm,name:"qa contractor a"}))).toBe("master_duplicate");
  const tradeA=await WorkerTrade.findOne({organizationId:aId}).orFail(),contractA=await Contractor.findOne({organizationId:aId}).orFail();
  const workerForm={organizationId:aId,recordId:"",revision:"0",creationKey:randomUUID(),name:"QA Worker A",phone:"9876543210",trade:String(tradeA._id),siteId:String(a2._id),contractorId:String(contractA._id),dailyRate:"750.25",otRate:"",openingBalance:"-125.60",joinedOn:"2024-02-29",notes:"QA private worker note"};
  expect(await saveWorker("",form({...workerForm,openingBalance:"2.001"}))).toBe("invalid_opening_balance");
  expect(await saveWorker("",form({...workerForm,siteId:String(b1._id)}))).toBe("worker_site_unavailable");
  expect(await saveWorker("",form({...workerForm,organizationId:bId}))).toBe("no_access");
  expect(await Worker.countDocuments({organizationId:aId})).toBe(0);
  const concurrent=await Promise.all([saveWorker("",form(workerForm)),saveWorker("",form(workerForm))]);
  expect(concurrent.sort()).toEqual(["worker_already_saved","worker_saved"].sort());
  const wA=await Worker.findOne({organizationId:aId}).orFail();
  expect(wA.dailyRatePaise).toBe(75025);expect(wA.otRatePaise).toBe(9400);expect(wA.openingBalancePaise).toBe(-12560);
  expect(String(wA.tradeId)).toBe(String(tradeA._id));expect(String(wA.contractorId)).toBe(String(contractA._id));
  const edit={...workerForm,recordId:String(wA._id),revision:"1",dailyRate:"800.04",otRate:"0"};
  expect(await saveWorker("",form(edit))).toBe("worker_saved");
  expect(await saveWorker("",form(edit))).toBe("master_conflict");
  expect((await Worker.findById(wA._id))?.otRatePaise).toBe(0);
  const archiveSite={organizationId:aId,recordId:String(a2._id),revision:String(a2.revision),archived:"true"};
  expect(await setSiteArchived("",form(archiveSite))).toBe("site_has_active_workers");
  const archiveTrade={organizationId:aId,recordId:String(tradeA._id),revision:"1",archived:"true"},archiveContract={organizationId:aId,recordId:String(contractA._id),revision:"1",archived:"true"};
  expect(await setTradeArchived("",form(archiveTrade))).toBe("trade_saved");
  expect(await setContractorArchived("",form(archiveContract))).toBe("contractor_saved");
  expect(await saveWorker("",form({...workerForm,creationKey:randomUUID()}))).toBe("trade_unavailable");
  expect(await saveWorker("",form({...workerForm,creationKey:randomUUID(),trade:"helper"}))).toBe("contractor_unavailable");
  expect(await saveWorker("",form({...edit,revision:"2",siteId:String(a3._id)}))).toBe("worker_saved");
  expect(await setSiteArchived("",form(archiveSite))).toBe("site_saved");
  expect(await setTradeArchived("",form({...archiveTrade,revision:"2",archived:"false"}))).toBe("trade_saved");
  expect(await setContractorArchived("",form({...archiveContract,revision:"2",archived:"false"}))).toBe("contractor_saved");
  expect(await setWorkerActive("",form({organizationId:aId,recordId:String(wA._id),siteId:String(a3._id),revision:"3",active:"false"}))).toBe("worker_saved");
  expect(await setSiteArchived("",form({organizationId:aId,recordId:String(a3._id),revision:String(a3.revision),archived:"true"}))).toBe("site_saved");
  expect(await setWorkerActive("",form({organizationId:aId,recordId:String(wA._id),siteId:String(a3._id),revision:"4",active:"true"}))).toBe("worker_site_unavailable");
  expect(await saveWorker("",form({...edit,revision:"4",siteId:String((await Site.findOne({organizationId:aId,archived:false}).orFail())._id)}))).toBe("worker_saved");
  const inactive=await Worker.findById(wA._id).orFail();
  expect(await setWorkerActive("",form({organizationId:aId,recordId:String(wA._id),siteId:String(inactive.siteId),revision:"5",active:"true"}))).toBe("worker_saved");
  expect(await Worker.countDocuments({organizationId:aId})).toBe(1);
  expect(await Audit.countDocuments({organizationId:aId,entityId:wA._id,action:/^worker\./})).toBe(6);
  expect(JSON.stringify(await Audit.find({entityId:wA._id}).lean())).not.toContain("9876543210");
  console.log("PASS worker exact paise, OT default, idempotent create, stale edits, plan flag, archival/reactivation and retained links");

  await loginAs(emailB);
  expect(await saveTrade("",form({...tradeForm,organizationId:bId}))).toBe("trade_saved");
  expect(await saveContractor("",form({...contractForm,organizationId:bId,name:"QA Contractor B"}))).toBe("contractor_saved");
  const tradeB=await WorkerTrade.findOne({organizationId:bId}).orFail(),contractB=await Contractor.findOne({organizationId:bId}).orFail();
  const formB={...workerForm,organizationId:bId,recordId:"",revision:"0",creationKey:randomUUID(),name:"QA Visible Worker B1",siteId:String(b1._id),trade:String(tradeB._id),contractorId:String(contractB._id)};
  expect(await saveWorker("",form({...formB,trade:String(tradeA._id)}))).toBe("trade_unavailable");
  expect(await saveWorker("",form({...formB,contractorId:String(contractA._id)}))).toBe("contractor_unavailable");
  expect(await saveWorker("",form(formB))).toBe("worker_saved");
  expect(await saveWorker("",form({...formB,creationKey:randomUUID(),siteId:String(b2._id),name:"QA Hidden Worker B2",trade:"mason",contractorId:""}))).toBe("worker_saved");
  const wB1=await Worker.findOne({organizationId:bId,name:formB.name}).orFail(),wB2=await Worker.findOne({organizationId:bId,name:"QA Hidden Worker B2"}).orFail();
  const member=await Membership.findOne({organizationId:bId,userId:staff._id}).orFail();
  expect(await saveRole("",form({organizationId:bId,roleId:String(member.roleId),name:"Supervisor",permissions:["sites.view","sites.update","sites.create","sites.archive","clients.view","clients.update","workers.view","workers.create","workers.update"]}))).toBe("role_saved");
  await loginAs(emailStaff,"integration-new-password-456");
  const ctx=await requireTenant();
  expect(canListWorkers(ctx)).toBe(true);
  expect((await Worker.find(workerScope(ctx)).lean()).map(w=>String(w._id))).toEqual([String(wB1._id)]);
  expect(await saveTrade("",form({...tradeForm,organizationId:bId,name:"Unauthorized Trade"}))).toBe("no_access");
  expect(await saveContractor("",form({...contractForm,organizationId:bId,name:"Unauthorized Contractor"}))).toBe("no_access");
  expect(await saveWorker("",form({...formB,creationKey:randomUUID(),siteId:String(b2._id),contractorId:""}))).toBe("no_access");
  const editB={...formB,recordId:String(wB1._id),revision:"1"};
  expect(await saveWorker("",form({...editB,siteId:String(b2._id)}))).toBe("no_access");
  expect(await saveWorker("",form({...editB,recordId:String(wB2._id),creationKey:wB2.creationKey,contractorId:""}))).toBe("no_access");
  expect(await saveWorker("",form({...editB,contractorId:""}))).toBe("no_access");
  expect(await saveWorker("",form({...editB,notes:"Scoped update accepted"}))).toBe("worker_saved");
  expect(await setWorkerActive("",form({organizationId:bId,recordId:String(wB2._id),siteId:String(b2._id),revision:"1",active:"false"}))).toBe("no_access");
  // Directly corrupt test data to prove the relation checker detects cross-tenant references.
  try{
   await Worker.collection.updateOne({_id:wB1._id},{$set:{siteId:a2._id,tradeId:tradeA._id,contractorId:contractA._id}});
   const rel=await checkRelationships(mongoose.connection.db!);
   expect(rel["workers.siteId_same_tenant"]).toBe(1);expect(rel["workers.tradeId_same_tenant"]).toBe(1);expect(rel["workers.contractorId_same_tenant"]).toBe(1);
   expect(rel["workers.active_on_archived_site"]).toBe(1);
  }finally{await Worker.collection.updateOne({_id:wB1._id},{$set:{siteId:b1._id,tradeId:tradeB._id,contractorId:contractB._id}});}
  expect(Object.values(await checkRelationships(mongoose.connection.db!)).every(v=>v===0)).toBe(true);
  console.log("PASS worker transfer boundaries, cross-tenant site/trade/contractor references, private directory access and integrity corruption detection");
  state.jar.clear();
 });
});

describe("Phase 6 actual Hajari",()=>{
 it("preserves wage snapshots, prevents duplicate days and unauthorized overrides, supports transactional bulk and reports",async()=>{
  delete process.env.EMAIL_AUTH_ENABLED;
  const aUser=await User.findOne({email:emailA}).orFail(),bUser=await User.findOne({email:emailB}).orFail(),staff=await User.findOne({email:emailStaff}).orFail();
  const a=await Organization.findOne({ownerId:aUser._id}).orFail(),b=await Organization.findOne({ownerId:bUser._id}).orFail();
  const aId=String(a._id),bId=String(b._id),day="2024-03-10",next="2024-03-11",overrideDay="2024-03-12",hiddenDay="2024-03-13";
  const loginAs=async(email:string,password=pw)=>{state.jar.clear();await redirectTo(login("",form({email,password})),"/workspace");};
  const wA=await Worker.findOne({organizationId:aId,name:"QA Worker A"}).orFail(),aSite=String(wA.siteId);
  const aOther=await Site.findOne({organizationId:aId,_id:{$ne:wA.siteId},archived:false}).orFail();
  const b1=await Site.findOne({organizationId:bId,name:"QA Assigned Site B1"}).orFail(),b2=await Site.findOne({organizationId:bId,name:"QA Hidden Site B2"}).orFail();
  const wB1=await Worker.findOne({organizationId:bId,name:"QA Visible Worker B1"}).orFail(),wB2=await Worker.findOne({organizationId:bId,name:"QA Hidden Worker B2"}).orFail();
  const editWorker=(w:typeof wA)=>({organizationId:String(w.organizationId),recordId:String(w._id),revision:String(w.revision),creationKey:w.creationKey,name:w.name,phone:w.phone,trade:w.tradeCode==="custom"?String(w.tradeId):w.tradeCode,siteId:String(w.siteId),contractorId:String(w.contractorId??""),dailyRate:String(w.dailyRatePaise/100),otRate:String(w.otRatePaise/100),openingBalance:String(w.openingBalancePaise/100),joinedOn:w.joinedOn,notes:w.notes});
  const row=(w:typeof wA,siteId=String(w.siteId),patch:Record<string,unknown>={})=>({workerId:String(w._id),siteId,revision:0,workerRevision:w.revision,status:"H",otHalfHours:1,remark:"QA historical remark",...patch});
  const save=(org:string,date:string,rows:unknown[])=>saveAttendance("",form({organizationId:org,date,rows:JSON.stringify(rows)}));
  const bulk=(org:string,date:string,siteId:string,kind:string)=>bulkAttendance("",form({organizationId:org,date,siteId,kind}));
  await loginAs(emailA);
  expect(await saveWorker("",form({...editWorker(wA),dailyRate:"750.25",otRate:"94.00"}))).toBe("worker_saved");
  const wa=await Worker.findById(wA._id).orFail();
  expect(await saveWorker("",form({...editWorker(wa),recordId:"",revision:"0",creationKey:randomUUID(),name:"QA Worker A2",trade:"mason",contractorId:""}))).toBe("worker_saved");
  const wa2=await Worker.findOne({organizationId:aId,name:"QA Worker A2"}).orFail();
  const now=new Date(),period=await SubscriptionPeriod.findOne({organizationId:aId,startsAt:{$lte:now},endsAt:{$gt:now}}).orFail();
  try{
   await SubscriptionPeriod.collection.updateOne({_id:period._id},{$set:{"plan.features":["sites","workers"]}});
   expect(await save(aId,day,[row(wa)])).toBe("attendance_feature_unavailable");
   expect(await bulk(aId,day,aSite,"present")).toBe("attendance_feature_unavailable");
  }finally{await SubscriptionPeriod.collection.updateOne({_id:period._id},{$set:{"plan.features":period.plan.features}});}
  expect(await save(aId,"2099-01-01",[row(wa)])).toBe("attendance_invalid_date");
  expect(await save(aId,day,[row(wa, aSite,{otHalfHours:33})])).toBe("attendance_invalid");
  expect(await save(aId,day,[row(wa),row(wa)])).toBe("attendance_invalid");
  expect(await save(aId,day,[row(wa,aSite,{workerRevision:wa.revision-1})])).toBe("attendance_conflict");
  expect(await save(aId,day,[row(wa),row(wB1,aSite)])).toBe("attendance_worker_unavailable");
  expect(await Attendance.countDocuments({organizationId:aId})).toBe(0);
  expect(await Audit.countDocuments({organizationId:aId,action:/^attendance\./})).toBe(0);
  const concurrent=await Promise.all([save(aId,day,[row(wa)]),save(aId,day,[row(wa)])]);
  expect(concurrent.sort()).toEqual(["attendance_conflict","attendance_saved"].sort());
  const first=await Attendance.findOne({organizationId:aId,workerId:wa._id,date:day}).orFail();
  expect(first.rateSnapshotPaise).toBe(75025);expect(first.otRateSnapshotPaise).toBe(9400);expect(first.wagePaise).toBe(42213);
  expect(await saveWorker("",form({...editWorker(wa),openingBalance:"0"}))).toBe("worker_opening_locked");
  expect(await saveWorker("",form({...editWorker(wa),joinedOn:next}))).toBe("worker_joined_after_attendance");
  expect(await saveWorker("",form({...editWorker(wa),dailyRate:"880.01",otRate:"100.01"}))).toBe("worker_saved");
  const updated=await Worker.findById(wa._id).orFail();
  expect(await save(aId,day,[row(updated,aSite,{revision:1,status:"P",otHalfHours:3})])).toBe("attendance_saved");
  expect(await save(aId,day,[row(updated,aSite,{revision:1,status:"A"})])).toBe("attendance_conflict");
  const historical=await Attendance.findById(first._id).orFail();
  expect(historical.rateSnapshotPaise).toBe(75025);expect(historical.otRateSnapshotPaise).toBe(9400);expect(historical.wagePaise).toBe(89125);
  expect(await bulk(aId,day,aSite,"present")).toBe("attendance_saved");
  expect(await bulk(aId,day,aSite,"present")).toBe("attendance_nothing_to_mark");
  expect((await Attendance.findOne({organizationId:aId,workerId:wa2._id,date:day}))?.status).toBe("P");
  expect(await bulk(aId,next,aSite,"copy")).toBe("attendance_saved");
  expect(await bulk(aId,next,aSite,"copy")).toBe("attendance_nothing_to_mark");
  const copied=await Attendance.findOne({organizationId:aId,workerId:wa._id,date:next}).orFail();
  expect(copied.status).toBe("P");expect(copied.otHalfHours).toBe(3);expect(copied.remark).toBe("");
  expect(copied.rateSnapshotPaise).toBe(88001);expect(copied.wagePaise).toBe(wagePaise("P",88001,10001,3));
  expect(await save(aId,overrideDay,[row(updated,String(aOther._id),{status:"A",otHalfHours:0})])).toBe("attendance_saved");
  const ctxA=await requireTenant();
  const original=await dailyAttendance(ctxA,overrideDay,aSite,1,50);
  expect(original.rows.some(r=>String(r.workerId)===String(wa._id))).toBe(false);
  expect(original.rows.some(r=>String(r.workerId)===String(wa2._id)&&!r.revision)).toBe(true);
  const actual=await dailyAttendance(ctxA,overrideDay,String(aOther._id),1,50);
  expect(actual.counts.A).toBe(1);expect(actual.wage).toBe("0");
  const repA=await attendanceReport(ctxA,"month","2024-03-01","");
  expect(repA.error).toBeNull();expect(repA.records).toHaveLength(5);
  const csv=attendanceCsv(repA.records,"month","2024-03",new Map(),en);expect(csv).toContain("QA Worker A");expect(csv).not.toContain("QA Hidden Worker B2");
  console.log("PASS exact P/H/A/OT wages, immutable snapshots, opening balance lock, rollback, duplicate race, full-scope bulk, copy current rates and actual-site roster");

  await loginAs(emailB);
  const bSite1=String(b1._id),bSite2=String(b2._id);
  expect(await save(bId,overrideDay,[row(wB1),row(wB2)])).toBe("attendance_saved");
  expect(await save(bId,hiddenDay,[row(wB1,bSite2),row(wB2)])).toBe("attendance_saved");
  const member=await Membership.findOne({organizationId:bId,userId:staff._id}).orFail();
  const permissions=["sites.view","sites.update","sites.create","sites.archive","clients.view","clients.update","workers.view","workers.create","workers.update","attendance.view","attendance.create","attendance.update","reports.view","reports.export"];
  expect(await saveRole("",form({organizationId:bId,roleId:String(member.roleId),name:"Supervisor",permissions}))).toBe("role_saved");
  await loginAs(emailStaff,"integration-new-password-456");
  const ctx=await requireTenant();expect(canListAttendance(ctx)).toBe(true);
  const list=await dailyAttendance(ctx,overrideDay,"",1,50);
  expect(list.rows.map(r=>r.name)).toEqual(["QA Visible Worker B1"]);
  expect(list.counts.H).toBe(1);
  expect((await dailyAttendance(ctx,hiddenDay,"",1,50)).rows).toEqual([]);
  expect(await bulk(bId,hiddenDay,bSite1,"present")).toBe("attendance_nothing_to_mark");
  expect(await save(bId,hiddenDay,[row(wB1,bSite1)])).toBe("no_access");
  expect(await save(bId,next,[row(wB1,bSite2)])).toBe("no_access");
  expect(await save(bId,next,[row(wB2,bSite1)])).toBe("no_access");
  expect(await save(bId,overrideDay,[row(wB2,bSite1,{revision:1})])).toBe("no_access");
  expect(await save(bId,overrideDay,[row(wB1,bSite1,{revision:1,status:"A",otHalfHours:0})])).toBe("attendance_saved");
  expect(await bulk(bId,overrideDay,bSite2,"present")).toBe("no_access");
  const rep=await attendanceReport(ctx,"month","2024-03-01","");
  expect(rep.records.map(r=>r.name)).toEqual(["QA Visible Worker B1"]);
  expect((await attendanceReport(ctx,"month","2024-03-01",bSite2)).error).toBe("no_access");
  const record=await Attendance.findOne({organizationId:bId,workerId:wB1._id,date:overrideDay}).orFail();
  try{
   await Attendance.collection.updateOne({_id:record._id},{$set:{siteId:aOther._id,workerId:wa._id,wagePaise:1}});
   const broken=await checkRelationships(mongoose.connection.db!);
   expect(broken["attendance.workerId_same_tenant"]).toBe(1);expect(broken["attendance.siteId_same_tenant"]).toBe(1);expect(broken["attendance.calculated_wage"]).toBe(1);
  }finally{await Attendance.collection.updateOne({_id:record._id},{$set:{siteId:b1._id,workerId:wB1._id,wagePaise:record.wagePaise}});}
  expect(Object.values(await checkRelationships(mongoose.connection.db!)).every(v=>v===0)).toBe(true);
  console.log("PASS actual-site history, source/destination authorization, scoped reports and integrity corruption detection");
  state.jar.clear();
 });
});

describe("Manual multi-account ledger and frozen historical worker payments",()=>{
 it("posts exact balances, validates scope, preserves historical linked payments",async()=>{
  const {FinanceAccount,LedgerEntry,LedgerPosting,WorkerPayment,FinanceCategory}=await import("@/modules/finance/models");
  const {saveAccount,saveBankEntry,saveFinancialEntry,voidFinancialEntry,saveFinanceCategory}=await import("@/modules/finance/actions");
  const {accountOptions,financeSites,categoryOptions,ledgerFilters,ledgerRead,payrollDetails}=await import("@/modules/finance/read");
  const {canListPayroll}=await import("@/modules/finance/access");
  const aUser=await User.findOne({email:emailA}).orFail(),bUser=await User.findOne({email:emailB}).orFail(),staff=await User.findOne({email:emailStaff}).orFail();
  const a=await Organization.findOne({ownerId:aUser._id}).orFail(),b=await Organization.findOne({ownerId:bUser._id}).orFail();
  const aId=String(a._id),bId=String(b._id),w=await Worker.findOne({organizationId:aId,name:"QA Worker A"}).orFail(),wb=await Worker.findOne({organizationId:bId,name:"QA Visible Worker B1"}).orFail();
  const site=String(w.siteId),b1=String(wb.siteId),b2=String((await Site.findOne({organizationId:bId,name:"QA Hidden Site B2"}).orFail())._id);
  const loginAs=async(email:string,password=pw)=>{state.jar.clear();await redirectTo(login("",form({email,password})),"/workspace");};
  const acc=(organizationId:string,name:string,openingBalance:string,siteId="")=>({organizationId,name,openingBalance,siteId,recordId:"",revision:"0",type:"bank",last4:"1234",ifsc:"HDFC0001234",openingDate:"2024-01-01"});
  const entry=(organizationId:string,accountId:string,patch:Record<string,string>={})=>({organizationId,accountId,recordId:"",revision:"0",creationKey:randomUUID(),source:"manual",kind:"in",date:"2024-03-10",amount:"1000.00",toAccountId:"",siteId:"",category:"client_payment",party:"QA manual receipt",reference:"",note:"",workerId:"",paymentType:"",mode:"",...patch});
  const save=(p:Record<string,string>)=>saveFinancialEntry("",form(p));
  await loginAs(emailA);
  expect(await saveAccount("",form(acc(aId,"QA HDFC","2000.00")))).toBe("finance_account_saved");
  expect(await saveAccount("",form(acc(aId,"QA SBI","500.00")))).toBe("finance_account_saved");
  expect(await saveAccount("",form(acc(aId,"QA Bad","-1")))).toBe("finance_invalid");
  expect(await saveAccount("",form(acc(aId,"qa hdfc","10")))).toBe("finance_duplicate");
  const h=await FinanceAccount.findOne({organizationId:aId,name:"QA HDFC"}).orFail(),s=await FinanceAccount.findOne({organizationId:aId,name:"QA SBI"}).orFail(),hid=String(h._id),sid=String(s._id);
  expect(await saveFinanceCategory("",form({organizationId:aId,recordId:"",revision:"0",name:"QA Hardware",kind:"out"}))).toBe("finance_category_saved");
  const cat=await FinanceCategory.findOne({organizationId:aId,name:"QA Hardware"}).orFail();
  expect(await save(entry(aId,hid,{date:"2023-12-31"}))).toBe("finance_before_opening");
  expect(await save(entry(aId,hid,{amount:"0"}))).toBe("finance_invalid");
  expect(await save(entry(aId,hid,{kind:"out",category:"material",amount:"2000.01",date:"2024-01-02"}))).toBe("finance_insufficient_balance");
  expect(await LedgerEntry.countDocuments({organizationId:aId})).toBe(0);expect(await LedgerPosting.countDocuments({organizationId:aId})).toBe(0);
  const deposit=entry(aId,hid);
  expect((await Promise.all([save(deposit),save(deposit)])).sort()).toEqual(["finance_already_saved","finance_entry_saved"]);
  const expense=entry(aId,hid,{kind:"out",category:String(cat._id),amount:"100.25",party:"QA material shop"});
  expect(await save(expense)).toBe("finance_entry_saved");
  expect(await save(entry(aId,hid,{kind:"transfer",category:"",toAccountId:sid,amount:"200.00"}))).toBe("finance_bank_only");
  // Seed a pre-simplification transfer solely in this isolated QA database.
  const transfer=await LedgerEntry.create({organizationId:a._id,creationKey:randomUUID(),source:"manual",kind:"transfer",date:"2024-03-10",amountPaise:20000,accountId:h._id,toAccountId:s._id,categoryCode:"",createdBy:aUser._id,updatedBy:aUser._id});
  await LedgerPosting.insertMany([{organizationId:a._id,entryId:transfer._id,accountId:h._id,revision:1,ordinal:0,effectiveDate:transfer.date,signedPaise:-20000,operation:"apply",createdBy:aUser._id},{organizationId:a._id,entryId:transfer._id,accountId:s._id,revision:1,ordinal:1,effectiveDate:transfer.date,signedPaise:20000,operation:"apply",createdBy:aUser._id}]);
  expect(await save(entry(aId,hid,{siteId:site}))).toBe("finance_bank_only");
  expect(await saveAccount("",form({...acc(aId,"QA HDFC","3000"),recordId:hid,revision:"1"}))).toBe("finance_opening_locked");
  const balances=async()=>Object.fromEntries((await accountOptions(await requireTenant())).map(x=>[x.name,x.balance]));
  expect(await balances()).toMatchObject({"QA HDFC":"269975","QA SBI":"70000"});
  const ctx=await requireTenant(),accounts=await accountOptions(ctx),sites=await financeSites(ctx),cats=await categoryOptions(ctx);
  const ledger=await ledgerRead(ctx,ledgerFilters({},accounts,sites,cats),accounts,cats,1,25);
  expect(ledger.total).toBe(3);expect(ledger.cashIn).toBe("100000");expect(ledger.cashOut).toBe("10025");
  const filtered=await ledgerRead(ctx,ledgerFilters({account:hid,kind:"out"},accounts,sites,cats),accounts,cats,1,25);
  expect(filtered.rows[0].runningBalance).toBe("269975");
  const upad=entry(aId,hid,{source:"worker",kind:"out",category:"labor",party:"",workerId:String(w._id),siteId:site,paymentType:"upad",mode:"bank_transfer",amount:"300.00"});
  expect(await save(upad)).toBe("finance_legacy_locked");
  // Seed a historical linked pair solely to test backward compatibility.
  const linkedId=new mongoose.Types.ObjectId(),paymentId=new mongoose.Types.ObjectId();
  const payment=await WorkerPayment.create({_id:paymentId,organizationId:a._id,ledgerEntryId:linkedId,workerId:w._id,workerNameSnapshot:w.name,accountId:h._id,siteId:w.siteId,date:"2024-03-10",amountPaise:30000,type:"upad",mode:"bank_transfer",createdBy:aUser._id,updatedBy:aUser._id});
  const linked=await LedgerEntry.create({_id:linkedId,organizationId:a._id,creationKey:randomUUID(),source:"worker",kind:"out",date:payment.date,amountPaise:payment.amountPaise,accountId:h._id,siteId:w.siteId,categoryCode:"labor",workerPaymentId:payment._id,party:w.name,createdBy:aUser._id,updatedBy:aUser._id});
  const posting=await LedgerPosting.create({organizationId:a._id,entryId:linked._id,accountId:h._id,revision:1,ordinal:0,effectiveDate:linked.date,signedPaise:-30000,operation:"apply",createdBy:aUser._id});
  expect(await balances()).toMatchObject({"QA HDFC":"239975","QA SBI":"70000"});
  const statement=async()=>await payrollDetails(await requireTenant(),String(w._id),"2024-03-01","2024-03-31",1,25);
  expect((await statement())?.balance.paid).toBe(BigInt(30000));
  expect(await saveBankEntry("",form({organizationId:aId,recordId:String(linked._id),revision:"1",creationKey:linked.creationKey,accountId:hid,kind:"out",amount:"350",date:linked.date,title:"Legacy",note:""}))).toBe("finance_legacy_locked");
  expect(await voidFinancialEntry("",form({organizationId:aId,recordId:String(linked._id),revision:"1",reason:"QA correction"}))).toBe("finance_legacy_locked");
  expect(await balances()).toMatchObject({"QA HDFC":"239975","QA SBI":"70000"});
  try{
   await WorkerPayment.collection.updateOne({_id:payment._id},{$set:{amountPaise:1}});
   await LedgerPosting.collection.updateOne({_id:posting._id},{$set:{signedPaise:-1}});
   const broken=await checkRelationships(mongoose.connection.db!);
   expect(broken["worker_payments.ledger_mirror"]).toBe(1);expect(broken["ledger_postings.effective_balance"]).toBe(1);
  }finally{
   await WorkerPayment.collection.updateOne({_id:payment._id},{$set:{amountPaise:payment.amountPaise}});
   await LedgerPosting.collection.updateOne({_id:posting._id},{$set:{signedPaise:posting.signedPaise}});
  }
  await loginAs(emailB);
  expect(await saveAccount("",form(acc(bId,"QA Visible B Bank","100",b1)))).toBe("finance_invalid");
  expect(await saveAccount("",form(acc(bId,"QA Visible B Bank","100")))).toBe("finance_account_saved");
  expect(await saveAccount("",form(acc(bId,"QA Hidden B Bank","100")))).toBe("finance_account_saved");
  expect(await saveAccount("",form(acc(bId,"QA Shared B Bank","100")))).toBe("finance_account_saved");
  const visible=String((await FinanceAccount.findOne({organizationId:bId,name:"QA Visible B Bank"}).orFail())._id),hidden=String((await FinanceAccount.findOne({organizationId:bId,name:"QA Hidden B Bank"}).orFail())._id);
  // Preserve historical site metadata on old accounts without using it to scope the bank statement.
  await FinanceAccount.collection.updateOne({_id:new mongoose.Types.ObjectId(visible)},{$set:{siteId:new mongoose.Types.ObjectId(b1)}});
  await FinanceAccount.collection.updateOne({_id:new mongoose.Types.ObjectId(hidden)},{$set:{siteId:new mongoose.Types.ObjectId(b2)}});
  expect(await save(entry(bId,hid))).toBe("finance_account_unavailable");
  expect(await save(entry(bId,hidden,{siteId:b2,party:"QA Hidden entry"}))).toBe("finance_bank_only");
  expect(await save(entry(bId,hidden,{party:"QA Hidden entry"}))).toBe("finance_entry_saved");
  const oldManual=await LedgerEntry.findOne({organizationId:bId,party:"QA Hidden entry"}).orFail();
  await LedgerEntry.collection.updateOne({_id:oldManual._id},{$set:{siteId:new mongoose.Types.ObjectId(b2)}});
  expect(await saveBankEntry("",form({organizationId:bId,recordId:String(oldManual._id),revision:"1",creationKey:oldManual.creationKey,accountId:hidden,kind:"in",amount:"1001.05",date:oldManual.date,title:"Legacy correction",note:"Legacy correction"}))).toBe("finance_entry_saved");
  expect(String((await LedgerEntry.findById(oldManual._id))?.siteId)).toBe(b2);
  // Legacy bank can now be selected without attaching any site to a new manual transaction.
  expect(await save(entry(bId,visible,{party:"QA Visible entry"}))).toBe("finance_entry_saved");
  expect((await LedgerEntry.findOne({organizationId:bId,party:"QA Visible entry"}))?.siteId).toBeNull();
  const member=await Membership.findOne({organizationId:bId,userId:staff._id}).orFail(),role=await Role.findById(member.roleId).orFail();
  expect(await saveRole("",form({organizationId:bId,roleId:String(member.roleId),name:"Supervisor",permissions:[...role.permissions,"accounts.view","accounts.manage","ledger.view","ledger.post","ledger.reverse","payroll.view","payroll.post"]}))).toBe("role_saved");
  await loginAs(emailStaff,"integration-new-password-456");
  const scoped=await requireTenant();expect(canListPayroll(scoped)).toBe(false);
  const scopedAccounts=await accountOptions(scoped);expect(scopedAccounts).toEqual([]);
  expect(await save(entry(bId,hidden,{siteId:b1}))).toBe("no_access");
  expect(await save(entry(bId,visible,{siteId:b1,kind:"transfer",category:"",toAccountId:hidden}))).toBe("no_access");
  expect(await save(entry(bId,visible,{party:"QA denied entry"}))).toBe("no_access");
  expect(await saveBankEntry("",form({organizationId:bId,recordId:"",revision:"0",creationKey:randomUUID(),accountId:visible,kind:"in",amount:"100",date:"2024-03-10",title:"Denied entry",note:"QA denied bank entry"}))).toBe("no_access");
  const scopedSites=await financeSites(scoped),scopedCats=await categoryOptions(scoped),visibleLedger=await ledgerRead(scoped,ledgerFilters({},scopedAccounts,scopedSites,scopedCats),scopedAccounts,scopedCats,1,25);
  expect(visibleLedger.rows).toEqual([]);
  expect(Object.values(await checkRelationships(mongoose.connection.db!)).every(v=>v===0)).toBe(true);
  console.log("PASS multi-bank manual entries, exact individual balances, transfers, duplicate prevention, atomic rollback, frozen historical Upad/Paghar mirror, tenant isolation and posting reconciliation");
  state.jar.clear();
 },60000);
});

describe("Phase 7 Hajari end-of-day manual Upad batch",()=>{
 it("atomically saves attendance and independent advances; protects retries, existing marks and tenant scope",async()=>{
  const {LedgerEntry,LedgerPosting,LabourPayment}=await import("@/modules/finance/models");
  const {accountOptions,payrollDetails}=await import("@/modules/finance/read");
  const {dailyUpadTotals}=await import("@/modules/attendance/read");
  const aUser=await User.findOne({email:emailA}).orFail(),bUser=await User.findOne({email:emailB}).orFail(),a=await Organization.findOne({ownerId:aUser._id}).orFail(),b=await Organization.findOne({ownerId:bUser._id}).orFail();
  const aId=String(a._id),bId=String(b._id),w=await Worker.findOne({organizationId:aId,name:"QA Worker A"}).orFail(),w2=await Worker.findOne({organizationId:aId,name:"QA Worker A2"}).orFail(),wb=await Worker.findOne({organizationId:bId,name:"QA Visible Worker B1"}).orFail();
  const day="2024-03-15",failedDay="2024-03-16";
  const loginAs=async(email:string,password=pw)=>{state.jar.clear();await redirectTo(login("",form({email,password})),"/workspace");};
  const mark=(worker:typeof w,revision=0,status="P")=>({workerId:String(worker._id),siteId:String(worker.siteId),revision,workerRevision:worker.revision,status,otHalfHours:0,remark:"QA end of day"});
  const pay=(worker:typeof w,amount:string,attendanceRevision=0)=>({workerId:String(worker._id),siteId:String(worker.siteId),attendanceRevision,creationKey:randomUUID(),amount});
  const save=(organizationId:string,date:string,rows:unknown[],upads:unknown[])=>saveAttendance("",form({organizationId,date,rows:JSON.stringify(rows),upads:JSON.stringify(upads)}));
  await loginAs(emailA);
  const getBalances=async()=>Object.fromEntries((await accountOptions(await requireTenant())).map(x=>[x.name,BigInt(x.balance)]));
  const initialBalances=await getBalances(),initialLedger=await LedgerEntry.countDocuments({organizationId:aId}),initialPostings=await LedgerPosting.countDocuments({organizationId:aId}),initialPayments=await LabourPayment.countDocuments({organizationId:aId}),initialAudits=await Audit.countDocuments({organizationId:aId});
  const first=pay(w,"125.50"),second=pay(w2,"90.00");
  // A foreign worker in a batch must roll back the earlier valid mark.
  expect(await save(aId,failedDay,[mark(w),mark(wb)],[pay(w,"50")])).toBe("attendance_worker_unavailable");
  expect(await Attendance.countDocuments({organizationId:aId,date:failedDay})).toBe(0);
  expect(await LedgerEntry.countDocuments({organizationId:aId})).toBe(initialLedger);expect(await LedgerPosting.countDocuments({organizationId:aId})).toBe(initialPostings);expect(await LabourPayment.countDocuments({organizationId:aId})).toBe(initialPayments);expect(await Audit.countDocuments({organizationId:aId})).toBe(initialAudits);
  expect(await getBalances()).toEqual(initialBalances);
  // An absent or unmarked worker must not be fabricated by the payment payload.
  expect(await save(aId,failedDay,[],[pay(w,"10",1)])).toBe("attendance_upad_mark_required");
  expect(await save(aId,day,[mark(w),mark(w2,0,"H")],[first,second])).toBe("attendance_upad_saved");
  expect(await Attendance.countDocuments({organizationId:aId,date:day})).toBe(2);
  expect(await LedgerEntry.countDocuments({organizationId:aId})).toBe(initialLedger);
  expect(await LedgerPosting.countDocuments({organizationId:aId})).toBe(initialPostings);
  const payments=await LabourPayment.find({organizationId:aId,date:day}).lean();
  expect(payments.map(p=>p.amountPaise).sort((a,b)=>a-b)).toEqual([9000,12550]);
  expect(await getBalances()).toEqual(initialBalances);
  const ctx=await requireTenant(),totals=await dailyUpadTotals(ctx,day,[w._id,w2._id]);expect(totals.get(String(w._id))).toBe("12550");expect(totals.get(String(w2._id))).toBe("9000");
  const p=await payrollDetails(ctx,String(w._id),day,day,1,25);expect(p?.balance.earned).toBe(BigInt(w.dailyRatePaise));expect(p?.balance.paid).toBe(BigInt(12550));
  // Replaying a combined batch with old mark revisions cannot duplicate credits or debits.
  expect(await save(aId,day,[mark(w),mark(w2,0,"H")],[first,second])).toBe("attendance_conflict");
  expect(await LabourPayment.countDocuments({organizationId:aId,date:day})).toBe(2);
  const extra=pay(w,"25.00",1);
  const concurrent=await Promise.all([save(aId,day,[],[extra]),save(aId,day,[],[extra])]);
  expect(concurrent.sort()).toEqual(["attendance_upad_conflict","attendance_upad_saved"]);
  expect((await Attendance.findOne({organizationId:aId,date:day,workerId:w._id}))?.revision).toBe(1);
  expect(await LabourPayment.countDocuments({organizationId:aId,date:day})).toBe(3);
  expect(await save(aId,day,[mark(w,1,"H")],[pay(w,"10",1)])).toBe("attendance_upad_saved");
  expect((await Attendance.findOne({organizationId:aId,date:day,workerId:w._id}))?.revision).toBe(2);
  expect((await dailyUpadTotals(await requireTenant(),day,[w._id])).get(String(w._id))).toBe("16050");
  expect(await save(aId,day,[],[pay(w,"1",1)])).toBe("attendance_upad_mark_required");
  expect(await getBalances()).toEqual(initialBalances);
  await loginAs(emailStaff,"integration-new-password-456");
  const restricted=await requireTenant();
  expect((await dailyUpadTotals(restricted,day,[w._id,wb._id])).size).toBe(0);
  expect(await save(bId,day,[mark(wb)],[pay(wb,"10")])).toBe("no_access");
  expect(await Attendance.countDocuments({organizationId:bId,date:day})).toBe(0);
  expect(Object.values(await checkRelationships(mongoose.connection.db!)).every(v=>v===0)).toBe(true);
  console.log("PASS atomic end-of-day Hajari/Upad, no account dependency, rollback on foreign worker, saved-mark-only payment, replay protection, daily totals and scoped denial");
  state.jar.clear();
 },60000);
});

describe("Simple company-wide bank statement",()=>{
 it("keeps exact site-free bank credits/debits, separate histories, correction/reversal and legacy reconciliation",async()=>{
  const {FinanceAccount,LedgerEntry,LedgerPosting}=await import("@/modules/finance/models");
  const {saveAccount,saveBankEntry,voidFinancialEntry}=await import("@/modules/finance/actions");
  const {accountOptions,bankStatementFilters,ledgerRead,statementSummary}=await import("@/modules/finance/read");
  const aUser=await User.findOne({email:emailA}).orFail(),org=await Organization.findOne({ownerId:aUser._id}).orFail(),organizationId=String(org._id);
  state.jar.clear();await redirectTo(login("",form({email:emailA,password:pw})),"/workspace");
  const account=(name:string,openingBalance:string)=>({organizationId,name,openingBalance,recordId:"",revision:"0",type:"bank",last4:"",ifsc:"",openingDate:"2024-01-01"});
  expect(await saveAccount("",form(account("QA Zeta Bank","1000.00")))).toBe("finance_account_saved");
  expect(await saveAccount("",form(account("QA Zulu Bank","200.00")))).toBe("finance_account_saved");
  const a=await FinanceAccount.findOne({organizationId,name:"QA Zeta Bank"}).orFail(),b=await FinanceAccount.findOne({organizationId,name:"QA Zulu Bank"}).orFail(),aid=String(a._id),bid=String(b._id);
  expect(a.siteId).toBeNull();expect(b.siteId).toBeNull();
  const input=(accountId:string,kind:string,amount:string,date:string,note:string)=>({organizationId,recordId:"",revision:"0",creationKey:randomUUID(),accountId,kind,amount,date,title:note,note});
  const save=(v:Record<string,string>)=>saveBankEntry("",form(v));
  const earlier=input(aid,"in","500.25","2024-01-05","QA bank deposit"),later=input(aid,"out","140.10","2024-02-01","QA bank withdrawal");
  expect(await save({...earlier,siteId:String((await Site.findOne({organizationId}).orFail())._id)})).toBe("finance_bank_only");
  expect(await save({...earlier,kind:"transfer"})).toBe("finance_invalid");
  expect(await save({...earlier,amount:"0.001"})).toBe("finance_invalid");
  expect(await save({...earlier,date:"2023-12-31"})).toBe("finance_before_opening");
  expect(await save({...earlier,accountId:String((await FinanceAccount.findOne({organizationId:{$ne:org._id}}).orFail())._id)})).toBe("finance_account_unavailable");
  expect(await save(later)).toBe("finance_entry_saved");
  expect((await Promise.all([save(earlier),save(earlier)])).sort()).toEqual(["finance_already_saved","finance_entry_saved"]);
  expect(await save(input(bid,"in","23.45","2024-01-10","Other bank only"))).toBe("finance_entry_saved");
  const ctx=await requireTenant(),read=async(accountId:string,raw:Record<string,unknown>={})=>{const accounts=await accountOptions(ctx);return ledgerRead(ctx,bankStatementFilters({...raw,account:accountId},accounts),accounts,[],1,25);};
  const statement=await read(aid),other=await read(bid);
  expect(statement.rows.map(x=>x.runningBalance)).toEqual(["136015","150025"]);expect(statement.cashIn).toBe("50025");expect(statement.cashOut).toBe("14010");
  expect(await statementSummary(ctx,(await accountOptions(ctx)).find(x=>x.id===aid)!,"2024-02-01","2024-02-29")).toEqual({opening:"150025",closing:"136015"});
  expect((await read(aid,{q:"QA bank deposit",kind:"in"})).rows[0].title).toBe("QA bank deposit");
  expect(other.rows.map(x=>x.note)).toEqual(["Other bank only"]);
  expect((await read(aid,{from:"2024-02-01",site:"not-a-site",kind:"out",source:"worker"})).rows.map(x=>x.runningBalance)).toEqual(["136015"]);
  expect(await LedgerEntry.countDocuments({organizationId,accountId:a._id,siteId:{$ne:null}})).toBe(0);
  const legacyH=await FinanceAccount.findOne({organizationId,name:"QA HDFC"}).orFail(),legacyS=await FinanceAccount.findOne({organizationId,name:"QA SBI"}).orFail();
  const hs=await read(String(legacyH._id)),ss=await read(String(legacyS._id));
  expect(BigInt(legacyH.openingBalancePaise)+BigInt(hs.cashIn)-BigInt(hs.cashOut)).toBe(BigInt((await accountOptions(ctx)).find(x=>x.id===String(legacyH._id))!.balance));
  expect(BigInt(legacyS.openingBalancePaise)+BigInt(ss.cashIn)-BigInt(ss.cashOut)).toBe(BigInt((await accountOptions(ctx)).find(x=>x.id===String(legacyS._id))!.balance));
  expect(await save(input(aid,"out","1500.01","2024-01-02","Too much before deposit"))).toBe("finance_insufficient_balance");
  const old=await LedgerEntry.findOne({organizationId,creationKey:later.creationKey}).orFail();
  expect(await save({...later,recordId:String(old._id),revision:"1",amount:"200.25"})).toBe("finance_entry_saved");
  expect((await read(aid)).rows[0].runningBalance).toBe("130000");
  expect(await voidFinancialEntry("",form({organizationId,recordId:String(old._id),revision:"2",reason:"QA reverse withdrawal"}))).toBe("finance_entry_voided");
  const final=await read(aid);expect(final.cashOut).toBe("0");expect(final.rows[0].status).toBe("void");expect(final.rows[0].runningBalance).toBeUndefined();expect(final.rows[1].runningBalance).toBe("150025");
  expect(await LedgerPosting.countDocuments({organizationId,entryId:old._id})).toBe(4);
  expect(Object.values(await checkRelationships(mongoose.connection.db!)).every(v=>v===0)).toBe(true);
  console.log("PASS simple bank-wise ledger: no site, exact date-ordered balances, isolated account history, old transfers, input validation, safe correction and cancellation");
  state.jar.clear();
 },60000);
});

describe("Contractor daily trade-group register",()=>{
 it("keeps separate labour/centering attendance and exact day Upad totals across pages, filters and historical trade changes",async()=>{
  const {LedgerEntry,LabourPayment}=await import("@/modules/finance/models");
  const {WorkerTrade}=await import("@/modules/labor/models");
  const aUser=await User.findOne({email:emailA}).orFail(),org=await Organization.findOne({ownerId:aUser._id}).orFail(),organizationId=String(org._id);
  const existing=await Worker.findOne({organizationId,name:"QA Worker A"}).orFail(),siteId=String(existing.siteId);
  const day="2024-04-01",next="2024-04-02",q="QA Daily Crew";
  state.jar.clear();await redirectTo(login("",form({email:emailA,password:pw})),"/workspace");
  const trade=await WorkerTrade.findOne({organizationId,name:"QA Scaffolding"}).orFail();
  const create=(name:string,work:string,dailyRate:string)=>saveWorker("",form({organizationId,recordId:"",revision:"0",creationKey:randomUUID(),name,phone:"",trade:work,siteId,contractorId:"",dailyRate,otRate:"0",openingBalance:"0",joinedOn:"2024-01-01",notes:""}));
  expect(await create(q+" Majoor","helper","600")).toBe("worker_saved");
  expect(await create(q+" Centering","centering","900.25")).toBe("worker_saved");
  expect(await create(q+" Custom",String(trade._id),"700")).toBe("worker_saved");
  const majoor=await Worker.findOne({organizationId,name:q+" Majoor"}).orFail(),centering=await Worker.findOne({organizationId,name:q+" Centering"}).orFail(),custom=await Worker.findOne({organizationId,name:q+" Custom"}).orFail();
  const ctx=await requireTenant();
  const get=(tradeKey="",page=1,size=50,date=day)=>dailyAttendance(ctx,date,siteId,page,size,tradeKey,q);
  const blank=await get();
  expect(blank.total).toBe(3);expect(blank.unmarked).toBe(3);expect(blank.wage).toBe("0");expect(blank.upad).toBe("0");
  expect(blank.groups.map(g=>g.tradeKey).sort()).toEqual(["helper","centering",String(trade._id)].sort());
  expect((await get("centering")).rows.map(r=>r.name)).toEqual([centering.name]);
  expect((await dailyAttendance(ctx,day,siteId,1,50,"",q+".*")).total).toBe(0);
  // Filtered bulk must never mark a different trade or name, even on another page.
  expect(await bulkAttendance("",form({organizationId,date:day,siteId,trade:"centering",q,kind:"present"}))).toBe("attendance_saved");
  expect(await Attendance.countDocuments({organizationId,date:day})).toBe(1);
  expect((await Attendance.findOne({organizationId,date:day,workerId:centering._id}).orFail()).tradeKeySnapshot).toBe("centering");
  const row=(w:typeof majoor,status:string,revision=0)=>({workerId:String(w._id),siteId,revision,workerRevision:w.revision,status,otHalfHours:0,remark:""});
  const upad=(w:typeof majoor,amount:string,attendanceRevision:number)=>({workerId:String(w._id),siteId,amount,attendanceRevision,creationKey:randomUUID()});
  const save=(rows:unknown[],upads:unknown[])=>saveAttendance("",form({organizationId,date:day,rows:JSON.stringify(rows),upads:JSON.stringify(upads)}));
  expect(await save([row(majoor,"H")],[upad(majoor,"100.50",0),upad(centering,"250.25",1)])).toBe("attendance_upad_saved");
  expect(await save([],[upad(centering,"50",1)])).toBe("attendance_upad_saved");
  const result=await get("",1,1);
  expect(result.total).toBe(3);expect(result.rows).toHaveLength(1);expect(result.counts).toEqual({P:1,H:1,A:0});expect(result.unmarked).toBe(1);
  expect(result.wage).toBe("120025");expect(result.upad).toBe("40075");
  const cent=await get("centering");expect(cent.rows[0]).toMatchObject({status:"P",wagePaise:90025,savedUpad:"30025",tradeKey:"centering",tradeFallback:false});expect(cent.upad).toBe("30025");expect(cent.wage).toBe("90025");
  const maj=await get("helper");expect(maj.rows[0]).toMatchObject({status:"H",wagePaise:30000,savedUpad:"10050"});expect(maj.upad).toBe("10050");
  expect((await get(String(trade._id))).rows[0]).toMatchObject({status:null,savedUpad:"0",tradeKey:String(trade._id)});
  expect(await LabourPayment.countDocuments({organizationId,date:day,workerId:{$in:[majoor._id,centering._id]},type:"upad",status:"posted"})).toBe(3);
  expect(await LedgerEntry.countDocuments({organizationId,date:day,source:"worker",status:"posted"})).toBe(0);
  // A voided advance never contributes to the selected-day total.
  const {voidLabourPayment,settleLabour}=await import("@/modules/finance/labour-actions");
  const additional=await LabourPayment.findOne({organizationId,date:day,workerId:centering._id,amountPaise:5000}).orFail();
  expect(await voidLabourPayment("",form({organizationId,recordId:String(additional._id),revision:"1",reason:"QA cancelled additional advance"}))).toBe("labour_payment_voided");
  expect((await get("centering")).upad).toBe("25025");
  const {payrollDetails,accountOptions}=await import("@/modules/finance/read");
  const bankBefore=await accountOptions(ctx),settlement=(amount:string,expectedDue:string)=>({organizationId,workerId:String(centering._id),date:day,creationKey:randomUUID(),amount,expectedDue,note:"QA settlement"});
  expect(await settleLabour("",form(settlement("651","65000")))).toBe("labour_due_changed");
  const part=settlement("150","65000");
  expect(await settleLabour("",form(part))).toBe("labour_settled");
  expect(await settleLabour("",form(part))).toBe("finance_already_saved");
  expect((await payrollDetails(ctx,String(centering._id),day,day,1,25))?.balance.payable).toBe(BigInt(50000));
  expect(await settleLabour("",form(settlement("500","50000")))).toBe("labour_settled");
  expect((await payrollDetails(ctx,String(centering._id),day,day,1,25))?.balance.payable).toBe(BigInt(0));
  expect(await accountOptions(ctx)).toEqual(bankBefore);

  // A later master trade change affects future marks, not previously saved categories or rates.
  expect(await saveWorker("",form({organizationId,recordId:String(centering._id),revision:String(centering.revision),creationKey:centering.creationKey,name:centering.name,phone:"",trade:"helper",siteId,contractorId:"",dailyRate:"800",otRate:"0",openingBalance:"0",joinedOn:centering.joinedOn,notes:""}))).toBe("worker_saved");
  expect((await get("centering")).rows.map(r=>r.name)).toEqual([centering.name]);
  const report=await attendanceReport(ctx,"day",day,siteId,"centering",true);
  expect(report.records.map(r=>r.name)).toEqual([centering.name]);
  expect(report.tradeKeys).toContain("helper");
  expect(report.records[0]).toMatchObject({tradeKey:"centering",rateSnapshotPaise:90025,tradeFallback:false});
  expect((await get("helper",1,50,next)).rows.map(r=>r.name)).toEqual([centering.name,majoor.name]);
  // Next day earns new wages after a completed settlement; an unrelated bank entry cannot alter this balance.
  const updatedCentering=await Worker.findById(centering._id).orFail();
  expect(await saveAttendance("",form({organizationId,date:next,rows:JSON.stringify([row(updatedCentering,"P")]),upads:"[]"}))).toBe("attendance_saved");
  const dueAfter=async()=> (await payrollDetails(ctx,String(centering._id),"1900-01-01",next,1,25))?.balance.payable;
  expect(await dueAfter()).toBe(BigInt(80000));
  const {saveBankEntry,voidFinancialEntry}=await import("@/modules/finance/actions");
  const bank=bankBefore.find(a=>a.name==="QA Zeta Bank")!;
  const manualKey=randomUUID();
  expect(await saveBankEntry("",form({organizationId,recordId:"",revision:"0",creationKey:manualKey,kind:"out",date:next,amount:"10.25",accountId:bank.id,title:"QA independent bank expense",note:"No labour relation"}))).toBe("finance_entry_saved");
  expect(await dueAfter()).toBe(BigInt(80000));
  const manual=await LedgerEntry.findOne({organizationId,creationKey:manualKey}).orFail();
  expect(await voidFinancialEntry("",form({organizationId,recordId:String(manual._id),revision:"1",reason:"QA reverse test-only bank expense"}))).toBe("finance_entry_voided");
  expect(await dueAfter()).toBe(BigInt(80000));

  // Old deployed records did not have a trade snapshot. Display a labelled current-trade fallback.
  const mark=await Attendance.findOne({organizationId,date:day,workerId:majoor._id}).orFail();
  await Attendance.collection.updateOne({_id:mark._id},{$unset:{tradeKeySnapshot:""}});
  try{expect((await get("helper")).rows[0]).toMatchObject({tradeKey:"helper",tradeFallback:true,savedUpad:"10050"});}
  finally{await Attendance.collection.updateOne({_id:mark._id},{$set:{tradeKeySnapshot:"helper"}});}
  expect(await bulkAttendance("",form({organizationId,date:day,siteId,trade:String(trade._id),q:q+" Custom",kind:"present"}))).toBe("attendance_saved");
  expect((await Attendance.findOne({organizationId,date:day,workerId:custom._id}).orFail()).tradeKeySnapshot).toBe(String(trade._id));
  expect((await get()).unmarked).toBe(0);
  expect(Object.values(await checkRelationships(mongoose.connection.db!)).every(v=>v===0)).toBe(true);
  // Site-restricted staff cannot get other companies' rows, group totals or account/payment details.
  state.jar.clear();await redirectTo(login("",form({email:emailStaff,password:"integration-new-password-456"})),"/workspace");
  const scoped=await dailyAttendance(await requireTenant(),day,"",1,50,"",q);
  expect(scoped.rows).toEqual([]);expect(scoped.groups).toEqual([]);expect(scoped.upad).toBeUndefined();
  console.log("PASS contractor register: filtered bulk, separate trades, historical trade snapshots, legacy fallback, exact full-filter day wages/advances, cancellation and tenant-safe totals");
  state.jar.clear();
 },60000);
});
