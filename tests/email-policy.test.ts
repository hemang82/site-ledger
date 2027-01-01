import {describe,expect,it} from "vitest";
import {emailAuthEnabled,accountMaySignIn} from "../src/modules/auth/email-policy";
describe("password-only registration policy",()=>{
 it("requires explicit email opt-in, not merely SMTP credentials",()=>{
  expect(emailAuthEnabled({})).toBe(false);
  expect(emailAuthEnabled({SMTP_URL:"smtp://example.invalid"})).toBe(false);
  expect(emailAuthEnabled({EMAIL_AUTH_ENABLED:"false"})).toBe(false);
  expect(emailAuthEnabled({EMAIL_AUTH_ENABLED:"true"})).toBe(true);
 });
 it("permits password-authenticated active users without a verified mailbox only when disabled",()=>{
  const user={platformRole:"user",status:"active"};
  expect(accountMaySignIn(user,false)).toBe(true);
  expect(accountMaySignIn(user,true)).toBe(false);
  expect(accountMaySignIn({...user,verifiedAt:new Date()},true)).toBe(true);
 });
 it("does not loosen blocked or administrator identity checks",()=>{
  expect(accountMaySignIn({platformRole:"user",status:"blocked"},false)).toBe(false);
  expect(accountMaySignIn({platformRole:"super_admin",status:"active"},false)).toBe(false);
  expect(accountMaySignIn({platformRole:"super_admin",status:"active",verifiedAt:new Date()},false)).toBe(true);
  expect(accountMaySignIn({platformRole:"other",status:"active"},false)).toBe(false);
 });
});
