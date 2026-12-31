import {createHmac,createCipheriv,createDecipheriv,randomBytes,timingSafeEqual} from "node:crypto";
const alphabet="ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export function decodeBase32(value:string){
 const input=value.toUpperCase().replace(/=+$/,"");
 if(!/^[A-Z2-7]+$/.test(input))throw new Error("Invalid base32");
 let buffer=0,bits=0;const bytes:number[]=[];
 for(const c of input){buffer=(buffer<<5)|alphabet.indexOf(c);bits+=5;if(bits>=8){bits-=8;bytes.push((buffer>>bits)&255);buffer&=(1<<bits)-1;}}
 if(bits&&buffer!==0)throw new Error("Invalid base32 padding");
 return Buffer.from(bytes);
}
export function totpAt(secret:Buffer,step:number,digits=6){
 const counter=Buffer.alloc(8);counter.writeBigUInt64BE(BigInt(step));
 const mac=createHmac("sha1",secret).update(counter).digest();
 const offset=mac[mac.length-1]&15;
 return String((mac.readUInt32BE(offset)&0x7fffffff)%10**digits).padStart(digits,"0");
}
export function matchingTotpStep(secret:Buffer,code:string,now=Date.now()){
 if(!/^\d{6}$/.test(code))return null;
 const step=Math.floor(now/30000);
 for(const candidate of [step,step-1,step+1]){
  if(candidate>=0&&timingSafeEqual(Buffer.from(code),Buffer.from(totpAt(secret,candidate))))return candidate;
 }
 return null;
}
export function mfaKey(value:string|undefined){
 if(!value||!/^[A-Za-z0-9+/]{43}=$/.test(value))throw new Error("Admin MFA key must be 32 bytes encoded in base64");
 const key=Buffer.from(value,"base64");if(key.length!==32)throw new Error("Invalid MFA key");return key;
}
export function encryptMfaSecret(secret:string,key:Buffer){
 const iv=randomBytes(12);const cipher=createCipheriv("aes-256-gcm",key,iv);
 return [iv.toString("base64"),Buffer.concat([cipher.update(secret,"utf8"),cipher.final()]).toString("base64"),cipher.getAuthTag().toString("base64")].join(".");
}
export function decryptMfaSecret(encoded:string,key:Buffer){
 const parts=encoded.split(".");if(parts.length!==3)throw new Error("Invalid MFA secret");
 const [iv,body,tag]=parts.map(p=>Buffer.from(p,"base64"));
 const decipher=createDecipheriv("aes-256-gcm",key,iv);decipher.setAuthTag(tag);
 return Buffer.concat([decipher.update(body),decipher.final()]).toString("utf8");
}
