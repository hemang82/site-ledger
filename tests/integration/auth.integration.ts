import {afterAll,beforeAll,describe,expect,it,vi} from "vitest";
import mongoose from "mongoose";
import {randomBytes} from "node:crypto";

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
  const terms={planId:"",name:"Standard",monthly:"999.99",yearly:"9999.99",trialDays:"14",siteLimit:"5",userLimit:"10",features:["sites","ledger"]};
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
