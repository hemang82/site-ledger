import "server-only";
import {Schema,model,models,type Model,type InferSchemaType} from "mongoose";
import {emailSchema,nameSchema} from "./validation";
import {ensureModelIndexes} from "../../lib/model-indexes";
import {delegablePermissions} from "../access/policy";
const oid=Schema.Types.ObjectId;
const nameField=(max:number)=>({type:String,required:true,trim:true,validate:(value:string)=>nameSchema(max).safeParse(value).success});
const emailField={type:String,required:true,trim:true,lowercase:true,validate:(value:string)=>emailSchema.safeParse(value).success};
const digestField={type:String,required:true,unique:true,match:/^[a-f0-9]{64}$/};
const positiveInteger={type:Number,min:0,validate:Number.isSafeInteger};
const userSchema=new Schema({
  name:nameField(100),email:{...emailField,unique:true},
  passwordHash:{type:String,required:true,select:false,match:/^scrypt-v1:[a-f0-9]{32}:[a-f0-9]{128}$/},verifiedAt:Date,authVersion:{...positiveInteger,default:0},
  status:{type:String,enum:["active","blocked"],default:"active"},
  platformRole:{type:String,enum:["user","super_admin"],default:"user"},
  adminMfaSecret:{type:String,select:false},adminLastTotpStep:{...positiveInteger,select:false},
},{timestamps:true});
const organizationSchema=new Schema({
  name:nameField(120),ownerId:{type:oid,ref:"User",required:true,unique:true},
  status:{type:String,enum:["pending","active","suspended"],default:"pending"},
  billingRevision:{...positiveInteger,default:0},masterRevision:{...positiveInteger,default:0},
  registrationSource:{type:String,enum:["self","admin"],default:"self"},createdBy:{type:oid,ref:"User"},
},{timestamps:true});
const roleSchema=new Schema({
  organizationId:{type:oid,ref:"Organization",required:true},name:nameField(80),
  permissions:{type:[{type:String,enum:delegablePermissions}],required:true,validate:(values:string[])=>values.length>0&&values.length<=delegablePermissions.length&&new Set(values).size===values.length},active:{type:Boolean,default:true},
},{timestamps:true});
roleSchema.index({organizationId:1,name:1},{unique:true});
const membershipSchema=new Schema({
  organizationId:{type:oid,ref:"Organization",required:true},userId:{type:oid,ref:"User",required:true},
  roleId:{type:oid,ref:"Role"},status:{type:String,enum:["active","inactive"],default:"active"},
  siteAccess:{type:String,enum:["all","assigned"],default:"assigned"},
  assignedSiteIds:{type:[{type:oid,ref:"Site"}],default:[],validate:(values:unknown[])=>values.length<=5000&&new Set(values.map(String)).size===values.length}
},{timestamps:true});
membershipSchema.index({organizationId:1,userId:1},{unique:true});
membershipSchema.index({userId:1,status:1});
const sessionSchema=new Schema({
  userId:{type:oid,ref:"User",required:true,index:true},authVersion:{...positiveInteger,default:0},adminMfa:{type:Boolean,default:false},tokenHash:digestField,
  expiresAt:{type:Date,required:true}
},{timestamps:true});
sessionSchema.index({expiresAt:1},{expireAfterSeconds:0});
const verificationSchema=new Schema({
  userId:{type:oid,ref:"User",required:true,unique:true},tokenHash:digestField,
  expiresAt:{type:Date,required:true}
});
verificationSchema.index({expiresAt:1},{expireAfterSeconds:0});
const resetSchema=new Schema({
  userId:{type:oid,ref:"User",required:true,unique:true},tokenHash:digestField,expiresAt:{type:Date,required:true}
});
resetSchema.index({expiresAt:1},{expireAfterSeconds:0});
const invitationSchema=new Schema({
 organizationId:{type:oid,ref:"Organization",required:true},email:emailField,roleId:{type:oid,ref:"Role",required:true},
 tokenHash:digestField,expiresAt:{type:Date,required:true},
 invitedBy:{type:oid,ref:"User",required:true}
},{timestamps:true});
invitationSchema.index({organizationId:1,email:1},{unique:true});
invitationSchema.index({expiresAt:1},{expireAfterSeconds:0});
const throttleSchema=new Schema({
  _id:{type:String,required:true},count:{...positiveInteger,required:true},expiresAt:{type:Date,required:true}
});
throttleSchema.index({expiresAt:1},{expireAfterSeconds:0});
const auditSchema=new Schema({
  organizationId:{type:oid,ref:"Organization",required:true,index:true},actorId:{type:oid,ref:"User",required:true},
  action:{type:String,required:true},entityId:{type:oid,required:true},details:{type:Schema.Types.Mixed}
},{timestamps:true});
function getModel<S extends Schema>(name:string,schema:S,collection:string):Model<InferSchemaType<S>> {
  schema.set("autoCreate",false);schema.set("autoIndex",false);
  return (models[name] ?? model(name,schema,collection)) as unknown as Model<InferSchemaType<S>>;
}
export const User=getModel("User",userSchema,"users");
export const Organization=getModel("Organization",organizationSchema,"organizations");
export const Role=getModel("Role",roleSchema,"roles");
export const Membership=getModel("Membership",membershipSchema,"organization_members");
export const Session=getModel("Session",sessionSchema,"sessions");
export const Verification=getModel("Verification",verificationSchema,"auth_tokens");
export const PasswordReset=getModel("PasswordReset",resetSchema,"password_resets");
export const Invitation=getModel("Invitation",invitationSchema,"invitations");
export const Throttle=getModel("Throttle",throttleSchema,"auth_throttles");
export const Audit=getModel("Audit",auditSchema,"audit_logs");
export async function ensureAuthIndexes() {
  await Promise.all([User,Organization,Role,Membership,Session,Verification,PasswordReset,Invitation,Throttle,Audit].map(ensureModelIndexes));
}
