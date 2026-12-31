import {describe,it,expect} from "vitest";
import {hashPassword,verifyPassword,newToken,digestToken} from "../src/modules/auth/crypto";
import {registerSchema} from "../src/modules/auth/validation";
describe("credentials",()=>{
 it("uses salted hashes and verifies correct passwords",async()=>{
  const p="example-long-password";const a=await hashPassword(p);const b=await hashPassword(p);
  expect(a).not.toBe(b);expect(a).not.toContain(p);expect(await verifyPassword(p,a)).toBe(true);expect(await verifyPassword("incorrect",a)).toBe(false);
 });
 it("rejects malformed hashes",async()=>expect(await verifyPassword("password","bad")).toBe(false));
 it("generates opaque tokens",()=>{const a=newToken();expect(a).toHaveLength(43);expect(newToken()).not.toBe(a);expect(digestToken(a)).toHaveLength(64);});
 it("validates registration and normalizes email",()=>{expect(registerSchema.parse({email:"A@EXAMPLE.COM",password:"long-example-password",name:"Test",company:"Test Company",platformRole:"super_admin"})).not.toHaveProperty("platformRole");expect(registerSchema.safeParse({email:"bad",password:"short"}).success).toBe(false);});
});
