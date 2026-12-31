import "server-only";
import {cookies} from "next/headers";
import en from "@/messages/en.json";
import gu from "@/messages/gu.json";
export async function getLocale(){return (await cookies()).get("sl_lang")?.value==="gu"?"gu":"en";}
export async function getMessages(){return (await getLocale())==="gu"?gu:en;}
