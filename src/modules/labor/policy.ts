import {z} from "zod";
import {nameSchema,objectIdSchema} from "../auth/validation";
import {cleanText,dateOnlySchema,phoneSchema,revisionInput,nameKey} from "../masters/policy";

export const standardTrades=["mason","helper","centering","plumber","electrician","painter","tile_fitter","fabricator"] as const;
export const tradeCodes=[...standardTrades,"custom"] as const;
export const maxRatePaise=9_999_999_999;
export const maxOpeningPaise=999_999_999_999;
const optionalId=z.union([z.literal(""),objectIdSchema]);
const creationKeySchema=z.uuidv4().transform(v=>v.toLowerCase());
const decimalPaise=(digits:number,signed=false)=>z.string().trim().regex(new RegExp(`^${signed?"-?":""}\\d{1,${digits}}(?:\\.\\d{1,2})?$`)).transform(value=>{
 const negative=value.startsWith("-"),[whole,fraction=""]=value.replace(/^-/,"").split(".");
 const result=Number(whole)*100+Number(fraction.padEnd(2,"0"));
 return negative&&result!==0?-result:result;
});
export const dailyRateSchema=decimalPaise(8).pipe(z.number().int().positive().max(maxRatePaise));
export const overtimeRateSchema=decimalPaise(8).pipe(z.number().int().min(0).max(maxRatePaise));
export const openingBalanceSchema=decimalPaise(10,true).pipe(z.number().int().min(-maxOpeningPaise).max(maxOpeningPaise));
// SRS round(dailyRate / 8) is nearest whole INR, not nearest paise.
export function defaultOvertimePaise(dailyPaise:number){return Math.floor((dailyPaise+400)/800)*100;}
export const tradeChoice=z.union([z.enum(standardTrades),objectIdSchema]);
const identity=z.object({organizationId:objectIdSchema,recordId:optionalId,revision:revisionInput});
export const workerInput=identity.extend({
 creationKey:creationKeySchema, name:nameSchema(120),phone:phoneSchema,trade:tradeChoice,siteId:objectIdSchema,contractorId:optionalId,
 dailyRate:dailyRateSchema,otRate:z.union([z.literal(""),overtimeRateSchema]),openingBalance:openingBalanceSchema,
 joinedOn:dateOnlySchema,notes:cleanText(1000).default(""),
}).transform(v=>({...v,tradeCode:standardTrades.includes(v.trade as typeof standardTrades[number])?v.trade as typeof standardTrades[number]:"custom" as const,tradeId:standardTrades.includes(v.trade as typeof standardTrades[number])?null:v.trade,otRatePaise:v.otRate===""?defaultOvertimePaise(v.dailyRate):v.otRate}));
export const workerStatusInput=z.object({organizationId:objectIdSchema,recordId:objectIdSchema,revision:revisionInput,siteId:objectIdSchema,active:z.enum(["true","false"]).transform(v=>v==="true")});
export const tradeInput=identity.extend({name:nameSchema(80)}).refine(v=>!standardTrades.some(code=>nameKey(code)===nameKey(v.name)),"Standard trade already exists");
export const contractorInput=identity.extend({name:nameSchema(120),contactPerson:cleanText(120).default(""),phone:phoneSchema,notes:cleanText(1000).default("")});
export const directoryStatusInput=z.object({organizationId:objectIdSchema,recordId:objectIdSchema,revision:revisionInput,archived:z.enum(["true","false"]).transform(v=>v==="true")});
export function workerFeatureAllowed(plan:{features:string[]}|null){return !plan||plan.features.includes("workers");}
export function tradeKeyOf(value:{tradeCode:string;tradeId?:unknown}){return value.tradeCode==="custom"?String(value.tradeId??""):value.tradeCode;}
