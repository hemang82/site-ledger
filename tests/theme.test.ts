import {describe,it,expect} from "vitest";
import {readFileSync} from "node:fs";
import {statusTone} from "../src/lib/status-tone";
import {siteTheme} from "../src/lib/theme";
function luminance(hex:string){
 const [r,g,b]=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(v=>v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4);
 return .2126*r+.7152*g+.0722*b;
}
function contrast(a:string,b:string){const [high,low]=[luminance(a),luminance(b)].sort((x,y)=>y-x);return (high+.05)/(low+.05);}
describe("Midnight Sapphire tokens",()=>{
 it("uses semantic feedback colors for existing action results",()=>{
  expect(statusTone("role_created")).toBe("success");
  expect(statusTone("invalid_login")).toBe("danger");
  expect(statusTone("too_many")).toBe("warning");
  expect(statusTone("check_email")).toBe("info");
 });
 it("keeps UI and metadata brand colors aligned",()=>{
  const css=readFileSync("src/app/globals.css","utf8");
  for(const [token,value] of [["primary",siteTheme.primary],["bg",siteTheme.background],["sidebar",siteTheme.sidebar],["ink",siteTheme.text],["primary-soft",siteTheme.accent]])expect(css).toContain("--"+token+": "+value);
  expect(readFileSync("public/icon.svg","utf8")).toContain(siteTheme.primary);
 });
 it("meets AA normal text contrast for primary and body text",()=>{
  expect(contrast("#FFFFFF",siteTheme.primary)).toBeGreaterThanOrEqual(4.5);
  expect(contrast(siteTheme.text,siteTheme.background)).toBeGreaterThanOrEqual(4.5);
  expect(contrast("#E8EDF7",siteTheme.sidebar)).toBeGreaterThanOrEqual(4.5);
 });
 it("keeps success, warning and error text independently readable",()=>{
  expect(contrast("#166534","#DCFCE7")).toBeGreaterThanOrEqual(4.5);
  expect(contrast("#92400E","#FEF3C7")).toBeGreaterThanOrEqual(4.5);
  expect(contrast("#B91C1C","#FEE2E2")).toBeGreaterThanOrEqual(4.5);
 });
});
