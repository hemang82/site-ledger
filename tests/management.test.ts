import {describe,it,expect} from "vitest";
import {mayManage,mayChangeMember,invitationIdentity} from "../src/modules/access/management";
import {delegablePermissions} from "../src/modules/access/policy";
describe("workspace administration",()=>{
 it("only permits owner mutations for the currently selected tenant",()=>{
  expect(mayManage(true,"A","A")).toBe(true);
  expect(mayManage(true,"A","B")).toBe(false);
  expect(mayManage(false,"A","A")).toBe(false);
  expect(mayManage(true,"A",null)).toBe(false);
 });
 it("protects the owner from member changes",()=>{
  expect(mayChangeMember("owner","owner")).toBe(false);
  expect(mayChangeMember("owner","staff")).toBe(true);
 });
 it("requires an existing invitee to use their own authenticated account",()=>{
  expect(invitationIdentity("a@example.com",null,true)).toBe(false);
  expect(invitationIdentity("a@example.com","b@example.com",true)).toBe(false);
  expect(invitationIdentity("a@example.com","a@example.com",true)).toBe(true);
  expect(invitationIdentity("a@example.com",null,false)).toBe(true);
  expect(invitationIdentity("a@example.com","b@example.com",false)).toBe(false);
 });
 it("keeps owner-only authority out of custom grants",()=>{
  expect(delegablePermissions).not.toContain("roles.manage");
  expect(delegablePermissions).not.toContain("subscription.manage");
  expect(delegablePermissions).not.toContain("company.manage");
  expect(delegablePermissions).toContain("team.view");
 });
});
