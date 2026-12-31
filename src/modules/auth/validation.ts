import {z} from "zod";
export const emailSchema=z.string().trim().email().max(254).toLowerCase();
export const loginSchema=z.object({email:emailSchema,password:z.string().min(1).max(128)});
export const registerSchema=loginSchema.extend({
  password:z.string().min(12).max(128),
  name:z.string().trim().min(2).max(100),
  company:z.string().trim().min(2).max(120)
});
