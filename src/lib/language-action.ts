"use server";
import {cookies} from "next/headers";
export async function setLanguage(form:FormData){
  const lang=form.get("lang")==="gu"?"gu":"en";
  (await cookies()).set("sl_lang",lang,{sameSite:"lax",path:"/",maxAge:31536000,secure:process.env.NODE_ENV==="production"});
}
