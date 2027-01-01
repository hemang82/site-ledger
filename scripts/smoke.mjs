import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {setTimeout as delay} from "node:timers/promises";
const port=process.env.SMOKE_PORT||"4321";
const origin="http://127.0.0.1:"+port;
const child=spawn(process.execPath,["node_modules/next/dist/bin/next","start","--hostname","127.0.0.1","--port",port],{stdio:"inherit",env:{...process.env,NEXT_TELEMETRY_DISABLED:"1",EMAIL_AUTH_ENABLED:"false"}});
try {
  let ready=false;
  for(let i=0;i<40;i++){
    if(child.exitCode!==null)throw new Error("Next.js exited before startup");
    try{const r=await fetch(origin+"/api/health");if(r.ok){ready=true;break;}}catch{}
    await delay(250);
  }
  assert(ready,"Server did not become ready");
  for(const path of ["/","/login","/register","/admin/login","/preview","/manifest.webmanifest","/api/health"]){
    const r=await fetch(origin+path,{redirect:"manual"});assert.equal(r.status,200,path);
  }
  for(const path of ["/forgot-password","/reset-password","/verify","/accept-invite","/accept-company"]){
    const r=await fetch(origin+path,{redirect:"manual"});assert.equal(r.status,307,path);assert.equal(new URL(r.headers.get("location"),origin).pathname,"/login");
  }
  const login=await (await fetch(origin+"/login?registered=1")).text();
  assert.match(login,/Account created successfully/);
  assert.doesNotMatch(login,/<a[^>]*href="\/forgot-password"/);
  assert.doesNotMatch(login,/<summary[^>]*>Resend verification<\/summary>/);
  for(const path of ["/workspace","/workspace/roles","/workspace/team"]){
    const r=await fetch(origin+path,{redirect:"manual"});assert.equal(r.status,307,path);assert.equal(new URL(r.headers.get("location"),origin).pathname,"/login");
  }
  for(const path of ["/admin","/admin/companies"]){const r=await fetch(origin+path,{redirect:"manual"});assert.equal(r.status,307,path);assert.equal(new URL(r.headers.get("location"),origin).pathname,"/admin/login");}
  const res=await fetch(origin,{headers:{Cookie:"sl_lang=gu"}});
  assert.match(await res.text(),/lang="gu"/);
  const health=await fetch(origin+"/api/health");assert.equal((await health.json()).service,"siteledger");
  const manifest=await (await fetch(origin+"/manifest.webmanifest")).json();
  assert.equal(manifest.theme_color,"#1D4ED8");assert.equal(manifest.background_color,"#F4F6FA");
  const preview=await (await fetch(origin+"/preview")).text();assert.match(preview,/aria-current="page"/);
  console.log("Smoke checks passed: public routes, authenticated route redirects, Gujarati locale, health response.");
}finally{
  child.kill("SIGTERM");
}
