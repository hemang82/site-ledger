import {describe,it,expect} from "vitest";
import {randomBytes} from "node:crypto";
import {parseEnv} from "node:util";
import {adminRecord,adminPassword,adminEmail,newSeed,verifyEnrollment,withAdminKey,validateKey} from "../scripts/admin-setup-core.mjs";
import {decodeBase32,decryptMfaSecret,totpAt} from "../src/modules/platform/mfa";
import {verifyPassword} from "../src/modules/auth/crypto";

describe("guided administrator setup",()=>{
 it("generates a 160-bit Base32 secret compatible with application TOTP",()=>{
  const seed=newSeed(),now=3450000,step=Math.floor(now/30000);
  expect(seed).toMatch(/^[A-Z2-7]{32}$/);
  expect(decodeBase32(seed)).toHaveLength(20);
  expect(verifyEnrollment(seed,totpAt(decodeBase32(seed),step),now)).toBe(true);
  expect(verifyEnrollment(seed,totpAt(decodeBase32(seed),step-1),now)).toBe(true);
  expect(verifyEnrollment(seed,"wrong",now)).toBe(false);
  expect(newSeed()).not.toBe(seed);
 });
 it("normalizes dedicated email and rejects invalid input",()=>{
  expect(adminEmail(" Test.Admin@example.invalid ")).toBe("test.admin@example.invalid");
  for(const value of ["bad","a@"," "])expect(()=>adminEmail(value)).toThrow();
  for(const value of ["short"," ".repeat(16),"x".repeat(129)])expect(()=>adminPassword(value)).toThrow();
  expect(()=>validateKey("invalid")).toThrow();
 });
 it("builds an admin record compatible with production password and MFA checks",async()=>{
  const password="test-only-strong-password-123",seed=newSeed(),key=randomBytes(32).toString("base64");
  const record=adminRecord({email:"Admin@example.invalid",password,seed,key});
  expect(record.platformRole).toBe("super_admin");
  expect(record.status).toBe("active");
  expect(record.verifiedAt).toBeInstanceOf(Date);
  expect(await verifyPassword(password,record.passwordHash)).toBe(true);
  expect(decryptMfaSecret(record.adminMfaSecret,Buffer.from(key,"base64"))).toBe(seed);
  expect(JSON.stringify(record)).not.toContain(password);
  expect(JSON.stringify(record)).not.toContain(seed);
  expect(JSON.stringify(record)).not.toContain(key);
 });
 it("changes only a blank or missing runtime MFA key and preserves CRLF and variables",()=>{
  const key=randomBytes(32).toString("base64");
  const original="# comment\r\nMONGODB_URI=mongodb://example.invalid/\r\nMONGODB_DB_NAME=siteledger_dev\r\nADMIN_MFA_ENCRYPTION_KEY=\r\nSMTP_URL=\r\n";
  const next=withAdminKey(original,key);
  expect(next).toBe(original.replace("ADMIN_MFA_ENCRYPTION_KEY=","ADMIN_MFA_ENCRYPTION_KEY="+key));
  expect(parseEnv(next)).toEqual({...parseEnv(original),ADMIN_MFA_ENCRYPTION_KEY:key});
  expect(parseEnv(withAdminKey("MONGODB_DB_NAME=siteledger_dev",key)).ADMIN_MFA_ENCRYPTION_KEY).toBe(key);
  expect(withAdminKey(next,key)).toBe(next);
 });
 it("never overwrites an existing key or ambiguous duplicate assignment",()=>{
  const key=randomBytes(32).toString("base64"),old=randomBytes(32).toString("base64");
  expect(()=>withAdminKey("ADMIN_MFA_ENCRYPTION_KEY="+old,key)).toThrow("Refusing to replace");
  expect(()=>withAdminKey("ADMIN_MFA_ENCRYPTION_KEY=\nADMIN_MFA_ENCRYPTION_KEY=\n",key)).toThrow("Keep only one");
 });
});
