import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {randomBytes,createHash} from "node:crypto";
import mongoose from "mongoose";
import {setTimeout as delay} from "node:timers/promises";
import {checkHajariBrowser} from "./hajari-browser.mjs";
import {checkRelationships} from "../src/lib/database-integrity.mjs";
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
  for(const path of ["/workspace","/workspace/roles","/workspace/team","/workspace/subscription","/workspace/company","/workspace/clients","/workspace/sites","/workspace/workers","/workspace/trades","/workspace/contractors","/workspace/attendance","/workspace/attendance/report","/workspace/accounts","/workspace/ledger","/workspace/payroll","/workspace/financial-categories"]){
    const r=await fetch(origin+path,{redirect:"manual"});assert.equal(r.status,307,path);assert.equal(new URL(r.headers.get("location"),origin).pathname,"/login");
  }
  for(const path of ["/admin","/admin/companies","/admin/companies/000000000000000000000001","/admin/plans","/admin/payments","/admin/subscriptions"]){const r=await fetch(origin+path,{redirect:"manual"});assert.equal(r.status,307,path);assert.equal(new URL(r.headers.get("location"),origin).pathname,"/admin/login");}
  const res=await fetch(origin,{headers:{Cookie:"sl_lang=gu"}});
  assert.match(await res.text(),/lang="gu"/);
  const health=await fetch(origin+"/api/health");assert.equal((await health.json()).service,"siteledger");
  const manifest=await (await fetch(origin+"/manifest.webmanifest")).json();
  assert.equal(manifest.theme_color,"#1D4ED8");assert.equal(manifest.background_color,"#F4F6FA");
  const preview=await (await fetch(origin+"/preview")).text();assert.match(preview,/aria-current="page"/);
  if(process.env.MONGODB_DB_NAME==="siteledger_test"&&process.env.SITELEDGER_TEST_MONGODB_URI&&process.env.MONGODB_URI===process.env.SITELEDGER_TEST_MONGODB_URI){
    const client=new mongoose.mongo.MongoClient(process.env.SITELEDGER_TEST_MONGODB_URI);
    const inserted=[];
    try{
      await client.connect();
      const db=client.db("siteledger_test");
      for(const [email,admin,paths] of [
        ["qa-billing-admin@example.invalid",true,["/admin","/admin/companies","/admin/plans","/admin/payments?status=all","/admin/subscriptions?state=all"]],
        ["qa-owner-a@example.invalid",false,["/workspace","/workspace/subscription","/workspace/company","/workspace/clients","/workspace/sites","/workspace/team","/workspace/workers","/workspace/trades","/workspace/contractors","/workspace/attendance?date=2024-03-10","/workspace/attendance?date=2024-03-15","/workspace/attendance?date=2024-04-01&trade=centering&q=QA%20Daily%20Crew","/workspace/attendance/report?mode=day&date=2024-04-01&trade=centering","/workspace/attendance/report?mode=month&month=2024-03","/workspace/accounts","/workspace/ledger","/workspace/payroll"]],
        ["qa-staff@example.invalid",false,["/workspace","/workspace/sites","/workspace/workers","/workspace/attendance?date=2024-03-12","/workspace/attendance/report?mode=month&month=2024-03"]],
      ]){
        const user=await db.collection("users").findOne({email});
        assert(user,"Missing integration fixture");
        const raw=randomBytes(32).toString("base64url");
        const {insertedId}=await db.collection("sessions").insertOne({userId:user._id,authVersion:user.authVersion??0,adminMfa:admin,tokenHash:createHash("sha256").update(raw).digest("hex"),expiresAt:new Date(Date.now()+60000),createdAt:new Date(),updatedAt:new Date()});
        inserted.push(insertedId);
        const org=await db.collection("organizations").findOne({ownerId:user._id});
        if(admin){
          const company=await db.collection("organizations").findOne({name:"Demo Company A"});
          paths.push("/admin/companies/"+company._id);
        }
        if(email==="qa-owner-a@example.invalid"){const worker=await db.collection("workers").findOne({organizationId:org._id,name:"QA Worker A"});paths.push("/workspace/payroll?worker="+worker._id);}
        const cookie="siteledger_session="+raw+(org?"; siteledger_org="+org._id:"");
        for(const path of paths){
          const r=await fetch(origin+path,{headers:{Cookie:cookie},redirect:"manual"});assert.equal(r.status,200,path);
          const html=await r.text();assert.doesNotMatch(html,/NEXT_REDIRECT|Application error: a server-side exception/);
          if(path==="/workspace/accounts"||path==="/workspace/ledger"){
            const rendered=html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,"");
            assert.match(rendered,/QA HDFC/);assert.doesNotMatch(rendered,/name="(?:siteId|site|category|toAccountId)"/);
            if(path==="/workspace/ledger"){assert.match(rendered,/QA material shop/);assert.match(rendered,/Cash In/);assert.match(rendered,/Cash Out/);assert.match(rendered,/Save Cash Out/);}
          }
          if(path.startsWith("/workspace/payroll"))assert.match(html,/QA Worker A/);
          if(path==="/workspace/subscription")assert.match(html,/Standard/);
          if(path==="/workspace/company"){assert.match(html,/QA Firm A Updated/);assert.match(html,/3456/);assert.doesNotMatch(html,/000000123456/);}
          if(path==="/workspace/clients")assert.match(html,/QA Client A/);
          if(path==="/workspace/sites"&&email==="qa-staff@example.invalid"){assert.match(html,/QA Assigned Site B1/);assert.doesNotMatch(html,/QA Hidden Site B2|QA Site A1/);}
          if(path==="/workspace/sites"&&email==="qa-owner-a@example.invalid")assert.match(html,/QA Site A4/);
          if(path==="/workspace/workers"&&email==="qa-staff@example.invalid"){assert.match(html,/QA Visible Worker B1/);assert.doesNotMatch(html,/QA Hidden Worker B2|QA Worker A|QA Contractor A/);}
          if(path==="/workspace/workers"&&email==="qa-owner-a@example.invalid"){assert.match(html,/QA Worker A/);assert.doesNotMatch(html,/QA Hidden Worker B2|QA Visible Worker B1/);}
          if(path==="/workspace/trades")assert.match(html,/QA Scaffolding/);
          if(path==="/workspace/contractors")assert.match(html,/QA Contractor A/);
          if(path.startsWith("/workspace/attendance")){
            // Client translation dictionaries are serialized in Next.js script tags for all
            // locales/roles. Check rendered controls separately; still check raw HTML/RSC for private account data.
            const rendered=html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,"");
            if(path.includes("date=2024-03-15")){assert.match(rendered,/Record Upad with Hajari/);assert.match(rendered,/New Upad/);assert.match(rendered,/160\.50/);assert.doesNotMatch(rendered,/QA HDFC|QA SBI/);}
            if(email==="qa-staff@example.invalid"){assert.doesNotMatch(rendered,/Record Upad with Hajari|New Upad|Upad paid on this date|Already paid on this date/);assert.doesNotMatch(html,/QA HDFC|QA SBI/);}
            if(email==="qa-owner-a@example.invalid"){
              if(path.includes("date=2024-04-01")){
                assert.match(rendered,/QA Daily Crew Centering/);assert.doesNotMatch(html,/QA Daily Crew Majoor|QA Daily Crew Custom/);
                if(!path.includes("/report")){assert.match(rendered,/Present/);assert.match(rendered,/Half day/);assert.match(rendered,/Absent/);assert.match(rendered,/250\.25/);assert.match(rendered,/900\.25/);assert.match(rendered,/Already paid on this date/);}
              }else assert.match(html,/QA Worker A/);
              assert.doesNotMatch(html,/QA Visible Worker B1|QA Hidden Worker B2/);
            }
            if(email==="qa-staff@example.invalid"){assert.match(html,/QA Visible Worker B1/);assert.doesNotMatch(html,/QA Hidden Worker B2|QA Worker A/);}
          }
        }
        if(!admin){
          const hdfc=await db.collection("finance_accounts").findOne({name:"QA HDFC"});
          const finance=await fetch(origin+"/api/finance/export?account="+hdfc._id,{headers:{Cookie:cookie},redirect:"manual"});
          if(email==="qa-staff@example.invalid"){assert.equal(finance.status,403);}
          else {
            assert.equal(finance.status,200);const ledgerCsv=await finance.text();assert.match(ledgerCsv,/QA material shop/);assert.doesNotMatch(ledgerCsv,/Site \/ project|QA Hidden entry/);
            const xlsx=await fetch(origin+"/api/finance/export?account="+hdfc._id+"&format=xlsx&from=2024-03-01&to=2024-03-31",{headers:{Cookie:cookie},redirect:"manual"});assert.equal(xlsx.status,200);const bytes=Buffer.from(await xlsx.arrayBuffer());assert.equal(bytes.readUInt32LE(0),0x04034b50);
            const printable=await fetch(origin+"/api/finance/export?account="+hdfc._id+"&format=print",{headers:{Cookie:cookie},redirect:"manual"});assert.equal(printable.status,200);assert.match(await printable.text(),/QA material shop/);
            const sbi=await db.collection("finance_accounts").findOne({name:"QA SBI",organizationId:org._id});
            const other=await fetch(origin+"/workspace/ledger?account="+sbi._id,{headers:{Cookie:cookie},redirect:"manual"});
            assert.equal(other.status,200);const otherHtml=await other.text();assert.match(otherHtml,/QA SBI/);assert.doesNotMatch(otherHtml,/QA material shop/);
            const foreign=await db.collection("finance_accounts").findOne({name:"QA Visible B Bank"});
            const denied=await fetch(origin+"/api/finance/export?account="+foreign._id,{headers:{Cookie:cookie},redirect:"manual"});assert.equal(denied.status,403);
            const categories=await fetch(origin+"/workspace/financial-categories",{headers:{Cookie:cookie},redirect:"manual"});assert.equal(categories.status,307);assert.equal(new URL(categories.headers.get("location"),origin).pathname,"/workspace/ledger");
          }
          const csv=await fetch(origin+"/api/attendance/export?mode=month&month=2024-03",{headers:{Cookie:cookie},redirect:"manual"});
          assert.equal(csv.status,200);assert.match(csv.headers.get("content-type"),/text\/csv/);assert.match(csv.headers.get("cache-control"),/no-store/);
          const csvBody=await csv.text();
          if(email==="qa-staff@example.invalid"){assert.match(csvBody,/QA Visible Worker B1/);assert.doesNotMatch(csvBody,/QA Hidden Worker B2|QA Worker A/);}
          else {assert.match(csvBody,/QA Worker A/);assert.doesNotMatch(csvBody,/QA Hidden Worker B2|QA Visible Worker B1/);}
          if(email==="qa-owner-a@example.invalid"){
            const filtered=await fetch(origin+"/api/attendance/export?mode=day&date=2024-04-01&trade=centering",{headers:{Cookie:cookie},redirect:"manual"});
            assert.equal(filtered.status,200);const body=await filtered.text();assert.match(body,/QA Daily Crew Centering/);assert.match(body,/Centering/);assert.doesNotMatch(body,/QA Daily Crew Majoor|QA Daily Crew Custom/);
            const gu=await fetch(origin+"/workspace/attendance?date=2024-04-01&trade=centering&q=QA%20Daily%20Crew",{headers:{Cookie:cookie+"; sl_lang=gu"},redirect:"manual"});
            assert.equal(gu.status,200);const rendered=(await gu.text()).replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,"");assert.match(rendered,/રોજની હાજરી/);assert.match(rendered,/સેન્ટરિંગ/);assert.match(rendered,/નવો ઉપાડ/);
            await checkHajariBrowser(origin,cookie,db,org);
            assert(Object.values(await checkRelationships(db)).every(v=>v===0),"Database relationship integrity after browser QA");
          }
          const invalid=await fetch(origin+"/api/attendance/export?mode=day&date=2099-01-01",{headers:{Cookie:cookie},redirect:"manual"});assert.equal(invalid.status,400);
        }
        if(email==="qa-staff@example.invalid"){
          for(const path of ["/workspace/company","/workspace/clients","/workspace/trades","/workspace/contractors","/workspace/payroll","/workspace/financial-categories","/workspace/accounts","/workspace/ledger"]){
            const r=await fetch(origin+path,{headers:{Cookie:cookie},redirect:"manual"});
            assert.equal(r.status,307,path);assert.equal(new URL(r.headers.get("location"),origin).pathname,"/no-access");
          }
        }
        if(!admin){
          const r=await fetch(origin+"/admin/plans",{headers:{Cookie:cookie},redirect:"manual"});
          assert.equal(r.status,307);assert.equal(new URL(r.headers.get("location"),origin).pathname,"/no-access");
        }
      }
      console.log("PASS authenticated production HTTP: admin company/plans/payment/subscription screens, owner subscription, master screens, assigned staff isolation, forbidden admin access");
    }finally{
      if(inserted.length)await client.db("siteledger_test").collection("sessions").deleteMany({_id:{$in:inserted}});
      await client.close();
    }
  }
  console.log("Smoke checks passed: public routes, authenticated route redirects, Gujarati locale, health response.");
}finally{
  child.kill("SIGTERM");
}
