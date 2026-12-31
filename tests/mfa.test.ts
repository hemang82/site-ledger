import {describe,it,expect} from "vitest";
import {randomBytes} from "node:crypto";
import {decodeBase32,totpAt,matchingTotpStep,encryptMfaSecret,decryptMfaSecret,mfaKey} from "../src/modules/platform/mfa";
describe("platform admin MFA",()=>{
 const seed=Buffer.from("12345678901234567890");
 it("matches RFC 6238 SHA-1 test vector",()=>expect(totpAt(seed,1,8)).toBe("94287082"));
 it("validates six-digit tokens in narrow time window",()=>{
  expect(matchingTotpStep(seed,totpAt(seed,10),300000)).toBe(10);
  expect(matchingTotpStep(seed,totpAt(seed,9),300000)).toBe(9);
  expect(matchingTotpStep(seed,totpAt(seed,6),300000)).toBeNull();
  expect(matchingTotpStep(seed,"abc",300000)).toBeNull();
 });
 it("decodes expected authenticator seed and rejects invalid alphabet",()=>{
  expect(decodeBase32("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ")).toEqual(seed);
  expect(()=>decodeBase32("not-valid!")).toThrow();
 });
 it("encrypts and authenticates secrets and rejects wrong keys",()=>{
  const key=randomBytes(32);const secret="GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
  const encoded=encryptMfaSecret(secret,key);
  expect(encoded).not.toContain(secret);
  expect(decryptMfaSecret(encoded,key)).toBe(secret);
  expect(()=>decryptMfaSecret(encoded,randomBytes(32))).toThrow();
  expect(mfaKey(key.toString("base64"))).toEqual(key);
  expect(()=>mfaKey("bad")).toThrow();
 });
});
