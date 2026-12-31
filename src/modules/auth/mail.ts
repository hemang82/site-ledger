import "server-only";
import nodemailer from "nodemailer";
export function mailConfigured(){
  return Boolean(process.env.SMTP_URL && process.env.MAIL_FROM && process.env.APP_URL);
}
export async function sendVerification(email:string,token:string) {
  const {SMTP_URL,MAIL_FROM,APP_URL}=process.env;
  if (!SMTP_URL || !MAIL_FROM || !APP_URL) throw new Error("Email not configured");
  const url=new URL("/verify",APP_URL);
  url.searchParams.set("token",token);
  await nodemailer.createTransport(SMTP_URL).sendMail({
    from:MAIL_FROM,to:email,subject:"Verify your SiteLedger account",
    text:"Confirm your email address: "+url.toString()+"\nThis link expires in 60 minutes."
  });
}
