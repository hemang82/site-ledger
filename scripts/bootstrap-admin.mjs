import mongoose from "mongoose";
import { databaseConfig } from "../src/lib/database-config.mjs";
import {randomBytes,scryptSync,createCipheriv} from "node:crypto";
// Explicit operator-only command: never promote an existing account.
const {uri,dbName}=databaseConfig();
const {ADMIN_BOOTSTRAP_EMAIL,ADMIN_BOOTSTRAP_PASSWORD,ADMIN_BOOTSTRAP_TOTP_SECRET,ADMIN_MFA_ENCRYPTION_KEY}=process.env;
const email=ADMIN_BOOTSTRAP_EMAIL?.trim().toLowerCase();
if(!email||!/^\S+@\S+\.\S+$/.test(email)||email.length>254||!ADMIN_BOOTSTRAP_PASSWORD||ADMIN_BOOTSTRAP_PASSWORD.length<16||ADMIN_BOOTSTRAP_PASSWORD.length>128||!ADMIN_BOOTSTRAP_TOTP_SECRET||! /^[A-Z2-7]{32}$/.test(ADMIN_BOOTSTRAP_TOTP_SECRET)||!ADMIN_MFA_ENCRYPTION_KEY||! /^[A-Za-z0-9+/]{43}=$/.test(ADMIN_MFA_ENCRYPTION_KEY))throw new Error("Configure a database, dedicated admin email, 16+ character password, random base32 authenticator secret and 32-byte base64 MFA key.");
const key=Buffer.from(ADMIN_MFA_ENCRYPTION_KEY,"base64");
if(key.length!==32)throw new Error("Invalid MFA key");
const salt=randomBytes(16),iv=randomBytes(12);
const hash=scryptSync(ADMIN_BOOTSTRAP_PASSWORD,salt,64,{N:32768,r:8,p:1,maxmem:64*1024*1024});
const cipher=createCipheriv("aes-256-gcm",key,iv);
const encrypted=[iv.toString("base64"),Buffer.concat([cipher.update(ADMIN_BOOTSTRAP_TOTP_SECRET,"utf8"),cipher.final()]).toString("base64"),cipher.getAuthTag().toString("base64")].join(".");
try{
 await mongoose.connect(uri,{dbName,serverSelectionTimeoutMS:5000,maxPoolSize:2});
 const users=mongoose.connection.collection("users");
 await users.createIndex({email:1},{unique:true});
 if(await users.findOne({email}))throw new Error("Account exists; refusing to promote or overwrite.");
 await users.insertOne({name:"Platform Administrator",email,passwordHash:"scrypt-v1:"+salt.toString("hex")+":"+hash.toString("hex"),verifiedAt:new Date(),authVersion:0,status:"active",platformRole:"super_admin",adminMfaSecret:encrypted,createdAt:new Date(),updatedAt:new Date()});
 console.log("Dedicated platform administrator created. Remove bootstrap password and authenticator secret from the environment.");
}finally{await mongoose.disconnect();}
