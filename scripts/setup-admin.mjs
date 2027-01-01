import {readFile,writeFile,rename,unlink,open} from "node:fs/promises";
import {resolve} from "node:path";
import {randomBytes} from "node:crypto";
import {parseEnv} from "node:util";
import {createInterface} from "node:readline/promises";
import {Writable} from "node:stream";
import mongoose from "mongoose";
import {databaseConfig} from "../src/lib/database-config.mjs";
import {SetupError,adminEmail,adminPassword,newSeed,verifyEnrollment,validateKey,withAdminKey,adminRecord,checkFirstAdmin,insertAdmin} from "./admin-setup-core.mjs";

const path=resolve(".env.local"),lockPath=resolve(".env.admin-setup.lock");
const runtimeKeys=["MONGODB_URI","MONGODB_DB_NAME","ADMIN_MFA_ENCRYPTION_KEY"];
let client,lock,rl,keySaved=false;
const abort=new AbortController();
function checkOverrides(source,expected,label){
 for(const name of runtimeKeys)if(source[name]!==undefined&&source[name]!==expected[name])throw new SetupError(label+" overrides "+name+". Use the same values as .env.local, or remove that override, then retry.");
}
async function optionalEnv(file){
 try{return parseEnv(await readFile(file,"utf8"));}
 catch(err){if(err?.code==="ENOENT")return {};throw err;}
}
async function persistKey(original,updated){
 if(updated===original)return;
 if(await readFile(path,"utf8")!==original)throw new SetupError(".env.local changed during setup. No account was created; retry.");
 const tmp=path+".setup-"+randomBytes(12).toString("hex");
 let created=false;
 try{
  await writeFile(tmp,updated,{flag:"wx",mode:0o600});created=true;
  await rename(tmp,path);created=false;
  keySaved=true;
 }finally{if(created)await unlink(tmp);}
}
async function main(){
 if(!process.stdin.isTTY||!process.stdout.isTTY)throw new SetupError("Run admin:setup interactively in a private local terminal, not through a pipe or CI.");
 // One guided setup per project directory. Lock contains no credentials.
 try{lock=await open(lockPath,"wx",0o600);}
 catch(err){if(err?.code==="EEXIST")throw new SetupError("Another setup may be running. Close it before retrying. Remove a stale .env.admin-setup.lock only if no setup process is running.");throw err;}
 let original;
 try{original=await readFile(path,"utf8");}
 catch(err){if(err?.code==="ENOENT")throw new SetupError("Create .env.local and configure MongoDB first. Run npm run db:check.");throw err;}
 const env=parseEnv(original);
 const {uri,dbName}=databaseConfig(env);
 if(dbName!=="siteledger_dev")throw new SetupError("Guided first-time setup is limited to the local siteledger_dev database.");
 if(env.ADMIN_BOOTSTRAP_PASSWORD||env.ADMIN_BOOTSTRAP_TOTP_SECRET)throw new SetupError("Clear old ADMIN_BOOTSTRAP_PASSWORD and ADMIN_BOOTSTRAP_TOTP_SECRET values from .env.local before guided setup.");
 checkOverrides(process.env,env,"Your shell environment");
 const development=await optionalEnv(resolve(".env.development.local"));
 checkOverrides(development,env,".env.development.local");
 // Resolve the future key before any enrollment prompts, without persisting it.
 const key=env.ADMIN_MFA_ENCRYPTION_KEY||randomBytes(32).toString("base64");
 validateKey(key);
 const expected={...env,ADMIN_MFA_ENCRYPTION_KEY:key};
 checkOverrides(process.env,expected,"Your shell environment");
 checkOverrides(development,expected,".env.development.local");
 client=new mongoose.mongo.MongoClient(uri,{serverSelectionTimeoutMS:5000,maxPoolSize:2});
 await client.connect();
 const db=client.db(dbName);
 const hello=await db.command({hello:1});
 if(!hello.setName&&hello.msg!=="isdbgrid")throw new SetupError("MongoDB transaction support is required; use a replica set such as Atlas.");
 await checkFirstAdmin(db);
 let muted=false;
 const output=new Writable({write(chunk,_encoding,done){if(!muted)process.stdout.write(chunk);done();}});
 output.columns=process.stdout.columns;
 rl=createInterface({input:process.stdin,output,terminal:true,historySize:0});
 rl.on("SIGINT",()=>abort.abort());
 rl.on("close",()=>abort.abort());
 const ask=label=>rl.question(label,{signal:abort.signal});
 const privateAsk=async label=>{
  process.stdout.write(label);muted=true;
  try{return await ask("");}
  finally{muted=false;process.stdout.write("\n");}
 };
 console.log("SiteLedger first-time Super Admin setup (siteledger_dev). No SMTP required.");
 console.log("Use a different email from your normal company account. This terminal must be private.");
 const email=adminEmail(await ask("Dedicated admin email: "));
 await checkFirstAdmin(db,email);
 const password=adminPassword(await privateAsk("Admin password (16–128 characters, hidden): "));
 if(password!==await privateAsk("Confirm password (hidden): "))throw new SetupError("Passwords do not match. No admin was created.");
 const seed=newSeed();
 // Intentional local-only enrollment display: never log or send this value elsewhere.
 console.log("\nOpen your authenticator app, choose manual setup key / time-based account.");
 console.log("Account: SiteLedger Super Admin ("+email+")");
 console.log("Private setup key (do not share or screenshot): "+seed);
 console.log("Type the current six-digit code from the app to confirm enrollment.");
 let confirmed=false;
 for(let attempt=0;attempt<3&&!confirmed;attempt++){
  confirmed=verifyEnrollment(seed,(await privateAsk("Authenticator code (hidden): ")).trim());
  if(!confirmed)console.log("Code did not match. Check your phone's automatic date/time and try the current code.");
 }
 if(!confirmed)throw new SetupError("Authenticator enrollment not confirmed. No admin was created.");
 if((await ask('Type CREATE to create the first administrator in siteledger_dev: ')).trim()!=="CREATE")throw new SetupError("Setup cancelled. No admin was created.");
 // Recheck the database before saving just the key or creating the admin.
 await checkFirstAdmin(db,email);
 await persistKey(original,withAdminKey(original,key));
 await insertAdmin(client,dbName,adminRecord({email,password,seed,key}),{firstOnly:true});
 console.log("\nSuper Admin created. The MFA encryption key is in .env.local; keep a secure backup.");
 console.log("Password and authenticator seed were not saved to .env.local. Continue at http://localhost:3000/admin/login.");
 console.log("Clear the visible enrollment key from your terminal; never share password, key or authenticator codes.");
}
try{await main();}
catch(err){
 process.exitCode=1;
 console.error(err instanceof SetupError?err.message:abort.signal.aborted?"Setup interrupted.": "Setup did not complete. Check MongoDB connection, database permissions, .env.local and retry. No secrets are printed.");
 if(keySaved)console.error("The generated MFA encryption key was saved. Keep it; retrying checks for an existing administrator before creating anything.");
}finally{
 rl?.close();
 try{await client?.close();}
 finally{
  if(lock){
   try{await lock.close();await unlink(lockPath);}
   catch{console.error("Could not remove the setup lock. Check no setup process is running before removing it.");}
  }
 }
}
