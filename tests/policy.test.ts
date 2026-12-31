import {describe,it,expect} from "vitest";
import {canAccess,tenantFilter} from "../src/modules/access/policy";
const a="123456789012345678901234",b="abcdefabcdefabcdefabcdef";
const ctx={organizationId:a,targetOrganizationId:a,active:true,owner:false,permissions:["attendance.view"],siteAccess:"assigned" as const,assignedSiteIds:[b]};
describe("tenant access",()=>{
 it("rejects cross-tenant owner access",()=>expect(canAccess({...ctx,owner:true,targetOrganizationId:b},"attendance.view",b)).toBe(false));
 it("rejects inactive membership",()=>expect(canAccess({...ctx,active:false,owner:true},"attendance.view",b)).toBe(false));
 it("enforces permission and site scope",()=>{
   expect(canAccess(ctx,"attendance.view",b)).toBe(true);
   expect(canAccess(ctx,"attendance.view",a)).toBe(false);
   expect(canAccess(ctx,"attendance.view")).toBe(false);
   expect(canAccess(ctx,"ledger.view",b)).toBe(false);
 });
 it("scopes record lookup",()=>{expect(tenantFilter(a,b)).toEqual({organizationId:a,_id:b});expect(()=>tenantFilter("bad")).toThrow();});
});
