// Optional real-browser QA on a disposable test MongoDB only. No third-party browser dependency.
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {existsSync,mkdtempSync,readFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {setTimeout as delay} from "node:timers/promises";
import {once} from "node:events";

async function until(check,message,timeout=18000){
 const start=Date.now();let last;
 while(Date.now()-start<timeout){try{last=await check();if(last)return last;}catch(e){last=e;}await delay(200);}
 throw new Error(message+(last instanceof Error?": "+last.message:""));
}
function browserProtocol(url){
 const socket=new WebSocket(url),pending=new Map();let seq=0;
 socket.addEventListener("message",e=>{
  const msg=JSON.parse(e.data),call=pending.get(msg.id);if(!call)return;
  pending.delete(msg.id);clearTimeout(call.timer);
  if(msg.error)call.reject(new Error(msg.error.message));else call.resolve(msg.result);
 });
 socket.addEventListener("close",()=>{for(const call of pending.values()){clearTimeout(call.timer);call.reject(new Error("Browser disconnected"));}pending.clear();});
 return {socket,ready:new Promise((resolve,reject)=>{socket.addEventListener("open",resolve,{once:true});socket.addEventListener("error",reject,{once:true});}),
  send(method,params={}){return new Promise((resolve,reject)=>{const id=++seq,timer=setTimeout(()=>{pending.delete(id);reject(new Error("CDP timeout: "+method));},10000);pending.set(id,{resolve,reject,timer});socket.send(JSON.stringify({id,method,params}));});}};
}

export async function checkHajariBrowser(origin,cookie,db,org){
 assert.equal(db.databaseName,"siteledger_test");
 const executable=[process.env.CHROME_BIN,"/usr/bin/google-chrome","/usr/bin/google-chrome-stable","/usr/bin/chromium","/usr/bin/chromium-browser","/opt/google/chrome/chrome"].find(p=>p&&existsSync(p));
 if(!executable){console.log("SKIP real browser Hajari QA: Chrome/Chromium not installed");return;}
 const dir=mkdtempSync(join(tmpdir(),"siteledger-hajari-"));
 const browser=spawn(executable,["--headless=new","--no-sandbox","--disable-dev-shm-usage","--disable-gpu","--no-first-run","--no-default-browser-check","--remote-debugging-port=0","--user-data-dir="+dir,"about:blank"],{stdio:"ignore"});
 let cdp;
 try{
  const port=await until(()=>{if(browser.exitCode!==null)throw new Error("Chrome exited");const f=join(dir,"DevToolsActivePort");return existsSync(f)&&readFileSync(f,"utf8").split("\n")[0];},"Chrome not ready");
  const page=await until(async()=>{const pages=await (await fetch("http://127.0.0.1:"+port+"/json/list")).json();return pages.find(p=>p.type==="page");},"Chrome page not ready");
  cdp=browserProtocol(page.webSocketDebuggerUrl);await cdp.ready;
  const call=(method,params)=>cdp.send(method,params);
  const evaluate=async(expression)=>{const result=await call("Runtime.evaluate",{expression,returnByValue:true,awaitPromise:true});if(result.exceptionDetails)throw new Error("Browser exception: "+result.exceptionDetails.text);return result.result.value;};
  await call("Network.enable");await call("Page.enable");
  for(const item of cookie.split("; ")){const i=item.indexOf("=");await call("Network.setCookie",{url:origin,name:item.slice(0,i),value:item.slice(i+1)});}
  await call("Network.setCookie",{url:origin,name:"sl_lang",value:"en"});
  await call("Emulation.setDeviceMetricsOverride",{width:390,height:844,deviceScaleFactor:1,mobile:true,screenWidth:390,screenHeight:844});
  await call("Emulation.setTouchEmulationEnabled",{enabled:true});
  const worker=await db.collection("workers").findOne({organizationId:org._id,name:"QA Daily Crew Majoor"});
  const ledgerCount=await db.collection("ledger_entries").countDocuments({organizationId:org._id});
  assert(worker,"Missing contractor browser QA fixtures");
  const date="2024-04-02",url=origin+"/workspace/attendance?"+new URLSearchParams({date,trade:"helper",q:"QA Daily Crew",site:String(worker.siteId)});
  await call("Page.navigate",{url});
  const row='[...document.querySelectorAll(".hajari-row")].find(r=>r.textContent.includes("QA Daily Crew Majoor"))';
  await until(()=>evaluate('!!('+row+')&&document.readyState==="complete"'),"Mobile register not rendered");
  // Check both responsive layout and that real client React events update the draft.
  const overflow=await evaluate('({width:window.innerWidth,scroll:document.documentElement.scrollWidth})');
  assert(overflow.width<=400&&overflow.scroll<=overflow.width+1,"Mobile register has horizontal overflow");
  await until(()=>evaluate('(()=>{const r='+row+';const b=r?.querySelector("button[data-status=P]");if(!b)return false;if(b.getAttribute("aria-pressed")!=="true")b.click();return b.getAttribute("aria-pressed")==="true"})()'),"Present toggle did not update");
  await evaluate('(()=>{const r='+row+';const i=r.querySelector("input[aria-label*=\\"New Upad\\"]");Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(i,"20.10");i.dispatchEvent(new Event("input",{bubbles:true}));i.dispatchEvent(new Event("change",{bubbles:true}));return true})()');
  await until(()=>evaluate('(()=>{const b=document.querySelector(".hajari-save button");return !!b&&!b.disabled&&b.textContent.includes("Save Hajari & Upad")})()'),"Mobile Upad amount/account did not enable save");
  await evaluate('document.querySelector(".hajari-save button").click()');
  const posted=await until(()=>db.collection("labour_payments").findOne({organizationId:org._id,workerId:worker._id,date,type:"upad",status:"posted",amountPaise:2010}),"Browser Upad not saved");
  const mark=await db.collection("attendance").findOne({organizationId:org._id,workerId:worker._id,date});
  assert.equal(mark.status,"P");assert.equal(mark.wagePaise,60000);assert.equal(posted.accountId,undefined);
  assert.equal(await db.collection("ledger_entries").countDocuments({organizationId:org._id}),ledgerCount,"Browser Upad affected bank ledger");
  await until(()=>evaluate('(()=>{const r='+row+';return !!r&&r.querySelector(".hajari-upad-saved")?.textContent.includes("20.10")&&r.querySelector(".state-chip")?.textContent==="Saved"})()'),"Saved amount/status did not refresh on the same row");
  await call("Emulation.setDeviceMetricsOverride",{width:1440,height:900,deviceScaleFactor:1,mobile:false});
  await delay(300);
  const desktop=await evaluate('({width:window.innerWidth,scroll:document.documentElement.scrollWidth})');
  assert(desktop.width>=1200&&desktop.scroll<=desktop.width+1,"Desktop register has horizontal overflow");
  await call("Emulation.setDeviceMetricsOverride",{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await call("Page.navigate",{url:origin+"/workspace/ledger"});
  await until(()=>evaluate('!!document.querySelector(".erp-row-button")'),"Mobile ERP ledger missing");
  assert(await evaluate('document.documentElement.scrollWidth<=window.innerWidth+1'),"Mobile ERP ledger overflows");
  await until(()=>evaluate('(()=>{if(document.querySelector(".erp-dialog[open]"))return true;document.querySelector(".erp-row-button")?.click();return !!document.querySelector(".erp-dialog[open]")})()'),"Transaction modal did not open");
  assert(await evaluate('(()=>{const d=[...document.querySelectorAll(".erp-dialog[open] dt")].find(x=>x.textContent.trim().toLowerCase()==="transaction date");return !!d&&/\\d{2} [A-Za-z]{3} \\d{4}/.test(d.nextElementSibling.textContent)})()'),"Transaction date label/value missing");
  await evaluate('document.querySelector(".erp-dialog[open] button").click()');
  await call("Emulation.setDeviceMetricsOverride",{width:1440,height:900,deviceScaleFactor:1,mobile:false});
  await delay(200);
  assert(await evaluate('document.documentElement.scrollWidth<=window.innerWidth+1'),"Desktop ERP ledger overflows");
  console.log("PASS real Chrome: 390px mobile Hajari status + Upad save, MongoDB independent Labour payment, ERP ledger modal, same-row refresh, 1440px desktop layout");
 }finally{
  // Close gracefully first so profile/Crashpad subprocesses can finish writing.
  if(cdp?.socket.readyState===WebSocket.OPEN)await cdp.send("Browser.close").catch(()=>{});
  cdp?.socket.close();
  if(browser.exitCode===null){const exited=once(browser,"exit");browser.kill("SIGTERM");await Promise.race([exited,delay(3000)]);}
  await delay(300);
  rmSync(dir,{recursive:true,force:true,maxRetries:10,retryDelay:150});
 }
}
