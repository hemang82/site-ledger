import {z} from "zod";

// Trim names, reject invisible/control-only input, preserve English/Gujarati text.
export const nameSchema=(max:number)=>z.string().trim().min(2).max(max)
  .refine(value=>!/\p{Cc}/u.test(value)&&/[\p{L}\p{N}]/u.test(value),"Invalid name");
export const emailSchema=z.string().trim().max(254).email().toLowerCase();
export const passwordSchema=z.string().min(12).max(128);
export const objectIdSchema=z.string().regex(/^[a-f0-9]{24}$/i);
export const tokenSchema=z.string().regex(/^[A-Za-z0-9_-]{43}$/);
export const loginSchema=z.object({email:emailSchema,password:z.string().min(1).max(128)});
export const registerSchema=loginSchema.extend({
  password:passwordSchema,
  name:nameSchema(100),
  company:nameSchema(120)
});
export const inviteAcceptanceSchema=z.object({
  token:tokenSchema,name:nameSchema(100).optional(),password:passwordSchema.optional()
});
export const resetSchema=z.object({
  token:tokenSchema,password:passwordSchema,confirm:passwordSchema
}).refine(x=>x.password===x.confirm);
