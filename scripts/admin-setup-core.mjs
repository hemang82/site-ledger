import {randomBytes,scryptSync,createCipheriv,createHmac,timingSafeEqual} from "node:crypto";
import {parseEnv} from "node:util";
import mongoose from "mongoose";
import {z} from "zod";

// Messages on SetupError are deliberately safe for operator terminals.
export class SetupError extends Error {}
const alphabet="ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const emailInput=z.string().trim().max(254).email().toLowerCase();
export function adminEmail(value){
 const result=emailInput.safeParse(value);
 if(!result.success)throw new SetupError("Enter a valid dedicated administrator email.");
 return result.data;
}
export function adminPassword(value){
 if(typeof value!=="string"||value.length<16||value.length>128||!value.trim())throw new SetupError("Use a unique administrator password of 16–128 characters.");
 return value;
}
export function validateKey(value){
 if(typeof value!=="string"||! /^[A-Za-z0-9+/]{43}=$/.test(value)||Buffer.from(value,"base64").toString("base64")!==value)throw new SetupError("The existing ADMIN_MFA_ENCRYPTION_KEY is invalid. Do not replace a key used by an existing administrator.");
 return Buffer.from(value,"base64");
}
function validateSeed(seed){
 if(typeof seed!=="string"||! /^[A-Z2-7]{32}$/.test(seed))throw new SetupError("Authenticator key must be 32 Base32 characters.");
 return seed;
}
export function newSeed(){
 let buffer=0,bits=0,result="";
 for(const byte of randomBytes(20)){
  buffer=(buffer<<8)|byte;bits+=8;
  while(bits>=5){bits-=5;result+=alphabet[(buffer>>bits)&31];}
  buffer&=(1<<bits)-1;
 }
 return result;
}
function seedBytes(seed){
 let buffer=0,bits=0;const bytes=[];
 for(const ch of validateSeed(seed)){
  buffer=(buffer<<5)|alphabet.indexOf(ch);bits+=5;
  if(bits>=8){bits-=8;bytes.push((buffer>>bits)&255);buffer&=(1<<bits)-1;}
 }
 return Buffer.from(bytes);
}
export function verifyEnrollment(seed,code,now=Date.now()){
 if(typeof code!=="string"||! /^\d{6}$/.test(code))return false;
 const secret=seedBytes(seed),step=Math.floor(now/30000);
 return [step,step-1,step+1].filter(n=>n>=0).some(n=>{
  const counter=Buffer.alloc(8);counter.writeBigUInt64BE(BigInt(n));
  const digest=createHmac("sha1",secret).update(counter).digest();
  const offset=digest[digest.length-1]&15;
  const expected=String((digest.readUInt32BE(offset)&0x7fffffff)%1000000).padStart(6,"0");
  return timingSafeEqual(Buffer.from(expected),Buffer.from(code));
 });
}
export function adminRecord({email,password,seed,key}){
 const normalized=adminEmail(email);
 adminPassword(password);validateSeed(seed);
 const encryptionKey=validateKey(key);
 const salt=randomBytes(16),iv=randomBytes(12);
 const hash=scryptSync(password,salt,64,{N:32768,r:8,p:1,maxmem:64*1024*1024});
 const cipher=createCipheriv("aes-256-gcm",encryptionKey,iv);
 const encrypted=[iv.toString("base64"),Buffer.concat([cipher.update(seed,"utf8"),cipher.final()]).toString("base64"),cipher.getAuthTag().toString("base64")].join(".");
 const now=new Date();
 // verifiedAt denotes the trusted operator-created identity, not mailbox verification.
 return {name:"Platform Administrator",email:normalized,passwordHash:"scrypt-v1:"+salt.toString("hex")+":"+hash.toString("hex"),verifiedAt:now,authVersion:0,status:"active",platformRole:"super_admin",adminMfaSecret:encrypted,createdAt:now,updatedAt:now};
}

// Only update the key assignment; verify that every other parsed variable is unchanged.
export function withAdminKey(original,key){
 validateKey(key);
 const old=parseEnv(original);
 if(old.ADMIN_MFA_ENCRYPTION_KEY){
  if(old.ADMIN_MFA_ENCRYPTION_KEY!==key)throw new SetupError("Refusing to replace an existing MFA key.");
  return original;
 }
 const pattern=/^[ \t]*(?:export[ \t]+)?ADMIN_MFA_ENCRYPTION_KEY[ \t]*=[^\r\n]*/gm;
 const matches=[...original.matchAll(pattern)];
 if(matches.length>1)throw new SetupError("Keep only one ADMIN_MFA_ENCRYPTION_KEY assignment in .env.local.");
 const assignment="ADMIN_MFA_ENCRYPTION_KEY="+key;
 const nl=original.includes("\r\n")?"\r\n":"\n";
 const updated=matches.length?original.replace(pattern,assignment):original+(original&&!original.endsWith("\n")?nl:"")+assignment+nl;
 const parsed=parseEnv(updated);
 if(parsed.ADMIN_MFA_ENCRYPTION_KEY!==key||Object.entries(old).some(([k,v])=>k!=="ADMIN_MFA_ENCRYPTION_KEY"&&parsed[k]!==v)||Object.keys(parsed).some(k=>k!=="ADMIN_MFA_ENCRYPTION_KEY"&&!(k in old)))throw new SetupError("Could not safely update .env.local. Check the file format.");
 return updated;
}

export async function checkFirstAdmin(db,email){
 const users=db.collection("users");
 if(await users.findOne({platformRole:"super_admin"},{projection:{_id:1}}))throw new SetupError("A platform administrator already exists. Use /admin/login; refusing to create another.");
 if(email&&await users.findOne({email},{projection:{_id:1}}))throw new SetupError("That email is already registered. Use a different dedicated administrator email; existing users cannot be promoted.");
}

// First-time guided bootstraps share a reserved audit ID. This serializes
// concurrent first-time attempts even from different machines. The user and
// audit event are inserted atomically. Manual operator bootstrap can add admins.
export async function insertAdmin(client,dbName,record,{firstOnly=false}={}){
 if(!["siteledger_dev","siteledger_test","siteledger_prod"].includes(dbName))throw new SetupError("Unexpected database name.");
 const db=client.db(dbName),users=db.collection("users"),audit=db.collection("platform_audit_logs");
 if(firstOnly)await checkFirstAdmin(db,record.email);
 await users.createIndex({email:1},{unique:true});
 await audit.createIndex({actorId:1});
 await client.withSession(session=>session.withTransaction(async()=>{
  if(firstOnly&&await users.findOne({platformRole:"super_admin"},{session,projection:{_id:1}}))throw new SetupError("A platform administrator already exists. No account was created.");
  if(await users.findOne({email:record.email},{session,projection:{_id:1}}))throw new SetupError("Account exists; refusing to promote or overwrite.");
  const {insertedId}=await users.insertOne(record,{session});
  const now=new Date();
  await audit.insertOne({
   ...(firstOnly?{_id:new mongoose.Types.ObjectId("000000000000000000000001")}:{}),
   actorId:insertedId,action:"admin.bootstrap",entityId:insertedId,details:{method:firstOnly?"guided":"operator"},createdAt:now,updatedAt:now
  },{session});
 }));
}
