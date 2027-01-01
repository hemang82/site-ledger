import "server-only";
import {createCipheriv,createDecipheriv,randomBytes} from "node:crypto";
import {bankAccountSchema} from "./policy";
export function companyDataKey(value=process.env.COMPANY_DATA_ENCRYPTION_KEY){
 if(!value||! /^[A-Za-z0-9+/]{43}=$/.test(value)||Buffer.from(value,"base64").toString("base64")!==value)throw new Error("Invalid company data encryption key");
 return Buffer.from(value,"base64");
}
export function encryptAccount(account:string,organizationId:string,key=companyDataKey()){
 const normalized=bankAccountSchema.parse(account);
 const iv=randomBytes(12),cipher=createCipheriv("aes-256-gcm",key,iv);
 cipher.setAAD(Buffer.from("siteledger:bank-account:v1:"+organizationId));
 const data=Buffer.concat([cipher.update(normalized,"utf8"),cipher.final()]);
 return ["v1",iv.toString("base64"),data.toString("base64"),cipher.getAuthTag().toString("base64")].join(":");
}
export function decryptAccount(encoded:string,organizationId:string,key=companyDataKey()){
 const [version,iv,data,tag,...rest]=encoded.split(":");
 if(version!=="v1"||!iv||!data||!tag||rest.length)throw new Error("Invalid encrypted account");
 const decipher=createDecipheriv("aes-256-gcm",key,Buffer.from(iv,"base64"));
 decipher.setAAD(Buffer.from("siteledger:bank-account:v1:"+organizationId));
 decipher.setAuthTag(Buffer.from(tag,"base64"));
 return bankAccountSchema.parse(Buffer.concat([decipher.update(Buffer.from(data,"base64")),decipher.final()]).toString("utf8"));
}
