import "server-only";
import nodemailer from "nodemailer";
import {emailAuthEnabled} from "./email-policy";
export function mailConfigured(){
  return emailAuthEnabled()&&Boolean(process.env.SMTP_URL && process.env.MAIL_FROM && process.env.APP_URL);
}
export async function sendVerification(email:string,token:string) {
  const {SMTP_URL,MAIL_FROM,APP_URL}=process.env;
  if (!emailAuthEnabled() || !SMTP_URL || !MAIL_FROM || !APP_URL) throw new Error("Email not configured");
  const url=new URL("/verify",APP_URL);
  url.searchParams.set("token",token);
  await nodemailer.createTransport(SMTP_URL,{disableFileAccess:true,disableUrlAccess:true}).sendMail({
    from:MAIL_FROM,to:email,subject:"Verify your SiteLedger account",
    text:"Confirm your email address: "+url.toString()+"\nThis link expires in 60 minutes."
  });
}

export async function sendAccountLink(email:string,token:string,purpose:"reset"|"invite"|"owner_invite"){
 const {SMTP_URL,MAIL_FROM,APP_URL}=process.env;
 if(!emailAuthEnabled()||!SMTP_URL||!MAIL_FROM||!APP_URL)throw new Error("Email not configured");
 const url=new URL(purpose==="reset"?"/reset-password":purpose==="owner_invite"?"/accept-company":"/accept-invite",APP_URL);
 url.searchParams.set("token",token);
 await nodemailer.createTransport(SMTP_URL,{disableFileAccess:true,disableUrlAccess:true}).sendMail({
  from:MAIL_FROM,to:email,subject:purpose==="reset"?"Reset your SiteLedger password":purpose==="owner_invite"?"Set up your SiteLedger company":"You have been invited to SiteLedger",
  text:(purpose==="reset"?"Reset your password (expires in 30 minutes): ":"Accept your workspace invitation (expires in 48 hours): ")+url.toString()
 });
}
