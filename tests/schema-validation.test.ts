import { describe, expect, it, vi } from "vitest";
import { Types } from "mongoose";
vi.mock("server-only",()=>({}));
import { User,Organization,Membership,Role,Session,Verification,Invitation,PasswordReset,Audit } from "../src/modules/auth/models";
import {OwnerInvite,PlatformAudit} from "../src/modules/platform/models";
import {registerSchema,resetSchema,inviteAcceptanceSchema} from "../src/modules/auth/validation";
const id=new Types.ObjectId();
const hash="a".repeat(64);
const passwordHash="scrypt-v1:"+"a".repeat(32)+":"+"b".repeat(128);
describe("server input boundaries",()=>{
 const valid={name:"હેમાંગ",company:"સાઇટ લેજર",email:" DEMO@EXAMPLE.COM ",password:"demo-only-password-123"};
 it("accepts Gujarati names and normalizes email",()=>expect(registerSchema.parse(valid).email).toBe("demo@example.com"));
 it.each(["  ","\u0000demo","!!!!","a","x".repeat(101)])("rejects invalid name %s",name=>expect(registerSchema.safeParse({...valid,name}).success).toBe(false));
 it.each(["bad","a@example", "a@b.com".repeat(40)])("rejects malformed email",email=>expect(registerSchema.safeParse({...valid,email}).success).toBe(false));
 it.each(["short","x".repeat(129)])("rejects unsafe password length",password=>expect(registerSchema.safeParse({...valid,password}).success).toBe(false));
 it("rejects inconsistent reset confirmation",()=>expect(resetSchema.safeParse({token:"a".repeat(43),password:"correct-password-1",confirm:"different-password-2"}).success).toBe(false));
 it("rejects malformed invitation and file input",()=>{expect(inviteAcceptanceSchema.safeParse({token:"bad"}).success).toBe(false);expect(registerSchema.safeParse({...valid,name:new Blob(["name"])}).success).toBe(false);});
});
describe("Mongoose schema validation (no database connection)",()=>{
 it("normalizes fields and validates new records",async()=>{
  const u=new User({name:"  Demo User  ",email:" DEMO@EXAMPLE.COM ",passwordHash});
  await expect(u.validate()).resolves.toBeUndefined();
  expect(u.name).toBe("Demo User");expect(u.email).toBe("demo@example.com");
  await expect(new User({name:"x",email:"bad"}).validate()).rejects.toThrow();
  await expect(new User({name:"Demo User",email:"demo@example.com",passwordHash:"raw password"}).validate()).rejects.toThrow();
 });
 it("requires a valid company owner and enum state",async()=>{
  await expect(new Organization({name:"Demo Company",ownerId:id}).validate()).resolves.toBeUndefined();
  await expect(new Organization({name:"Demo Company",ownerId:"bad",status:"unknown"}).validate()).rejects.toThrow();
 });
 it("blocks unknown, owner-only, duplicate and empty permissions",async()=>{
  const mk=(permissions:string[])=>new Role({organizationId:id,name:"Supervisor",permissions});
  await expect(mk(["sites.view"]).validate()).resolves.toBeUndefined();
  for(const p of [[],["unknown"],["company.manage"],["sites.view","sites.view"]])await expect(mk(p).validate()).rejects.toThrow();
 });
 it("validates token digest format",async()=>{
  await expect(new Verification({userId:id,tokenHash:hash,expiresAt:new Date()}).validate()).resolves.toBeUndefined();
  await expect(new Session({userId:id,tokenHash:"raw token",expiresAt:new Date()}).validate()).rejects.toThrow();
 });
 it("declares concrete reference metadata for all implemented relationships",()=>{
  for(const [model,path,ref] of [
    [Organization,"ownerId","User"],[Organization,"createdBy","User"],[Role,"organizationId","Organization"],
    [Membership,"userId","User"],[Membership,"organizationId","Organization"],[Membership,"roleId","Role"],
    [Session,"userId","User"],[Verification,"userId","User"],[PasswordReset,"userId","User"],
    [Invitation,"organizationId","Organization"],[Invitation,"roleId","Role"],[Invitation,"invitedBy","User"],
    [Audit,"organizationId","Organization"],[Audit,"actorId","User"],[OwnerInvite,"invitedBy","User"],[PlatformAudit,"actorId","User"]
  ] as const)expect((model.schema.obj as Record<string,{ref?:string}>)[path].ref).toBe(ref);
 });
 it("declares unique owner, tenant-member, tenant-role and token constraints",()=>{
  expect(Organization.schema.indexes()).toContainEqual([{ownerId:1},expect.objectContaining({unique:true})]);
  expect(Membership.schema.indexes()).toContainEqual([{organizationId:1,userId:1},expect.objectContaining({unique:true})]);
  expect(Role.schema.indexes()).toContainEqual([{organizationId:1,name:1},expect.objectContaining({unique:true})]);
  expect(Session.schema.indexes()).toContainEqual([{expiresAt:1},expect.objectContaining({expireAfterSeconds:0})]);
 });
});
