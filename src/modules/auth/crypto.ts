import {randomBytes,scrypt,timingSafeEqual,createHash} from "node:crypto";
const derive=(password:string,salt:Buffer)=>new Promise<Buffer>((resolve,reject)=>{
  scrypt(password,salt,64,{N:32768,r:8,p:1,maxmem:64*1024*1024},(err,key)=>err?reject(err):resolve(key));
});
export async function hashPassword(password:string) {
  const salt=randomBytes(16);
  return "scrypt-v1:"+salt.toString("hex")+":"+(await derive(password,salt)).toString("hex");
}
export async function verifyPassword(password:string,encoded:string) {
  const [version,salt,key,...rest]=encoded.split(":");
  if (version!=="scrypt-v1" || !/^[a-f0-9]{32}$/.test(salt??"") || !/^[a-f0-9]{128}$/.test(key??"") || rest.length) return false;
  return timingSafeEqual(await derive(password,Buffer.from(salt,"hex")),Buffer.from(key,"hex"));
}
export const newToken=()=>randomBytes(32).toString("base64url");
export const digestToken=(token:string)=>createHash("sha256").update(token).digest("hex");
