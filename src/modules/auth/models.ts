import "server-only";
import {Schema,model,models,type Model,type InferSchemaType} from "mongoose";
const oid=Schema.Types.ObjectId;
const userSchema=new Schema({
  name:{type:String,required:true},email:{type:String,required:true,unique:true},
  passwordHash:{type:String,required:true,select:false},verifiedAt:Date,authVersion:{type:Number,default:0},
  status:{type:String,enum:["active","blocked"],default:"active"},
  platformRole:{type:String,enum:["user","super_admin"],default:"user"},
  adminMfaSecret:{type:String,select:false},adminLastTotpStep:{type:Number,select:false},
},{timestamps:true});
const organizationSchema=new Schema({
  name:{type:String,required:true},ownerId:{type:oid,required:true,unique:true},
  status:{type:String,enum:["pending","active","suspended"],default:"pending"},
  registrationSource:{type:String,enum:["self","admin"],default:"self"},createdBy:{type:oid},
},{timestamps:true});
const roleSchema=new Schema({
  organizationId:{type:oid,required:true},name:{type:String,required:true},
  permissions:{type:[String],default:[]},active:{type:Boolean,default:true},
},{timestamps:true});
roleSchema.index({organizationId:1,name:1},{unique:true});
const membershipSchema=new Schema({
  organizationId:{type:oid,required:true},userId:{type:oid,required:true},
  roleId:{type:oid},status:{type:String,enum:["active","inactive"],default:"active"},
  siteAccess:{type:String,enum:["all","assigned"],default:"assigned"},
  assignedSiteIds:{type:[oid],default:[]}
},{timestamps:true});
membershipSchema.index({organizationId:1,userId:1},{unique:true});
membershipSchema.index({userId:1,status:1});
const sessionSchema=new Schema({
  userId:{type:oid,required:true,index:true},authVersion:{type:Number,default:0},adminMfa:{type:Boolean,default:false},tokenHash:{type:String,required:true,unique:true},
  expiresAt:{type:Date,required:true}
},{timestamps:true});
sessionSchema.index({expiresAt:1},{expireAfterSeconds:0});
const verificationSchema=new Schema({
  userId:{type:oid,required:true,unique:true},tokenHash:{type:String,required:true,unique:true},
  expiresAt:{type:Date,required:true}
});
verificationSchema.index({expiresAt:1},{expireAfterSeconds:0});
const resetSchema=new Schema({
  userId:{type:oid,required:true,unique:true},tokenHash:{type:String,required:true,unique:true},expiresAt:{type:Date,required:true}
});
resetSchema.index({expiresAt:1},{expireAfterSeconds:0});
const invitationSchema=new Schema({
 organizationId:{type:oid,required:true},email:{type:String,required:true},roleId:{type:oid,required:true},
 tokenHash:{type:String,required:true,unique:true},expiresAt:{type:Date,required:true},
 invitedBy:{type:oid,required:true}
},{timestamps:true});
invitationSchema.index({organizationId:1,email:1},{unique:true});
invitationSchema.index({expiresAt:1},{expireAfterSeconds:0});
const throttleSchema=new Schema({
  _id:{type:String,required:true},count:{type:Number,required:true},expiresAt:{type:Date,required:true}
});
throttleSchema.index({expiresAt:1},{expireAfterSeconds:0});
const auditSchema=new Schema({
  organizationId:{type:oid,required:true,index:true},actorId:{type:oid,required:true},
  action:{type:String,required:true},entityId:{type:oid,required:true},details:{type:Schema.Types.Mixed}
},{timestamps:true});
function getModel<S extends Schema>(name:string,schema:S,collection:string):Model<InferSchemaType<S>> {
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
  await Promise.all([User,Organization,Role,Membership,Session,Verification,PasswordReset,Invitation,Throttle,Audit].map(m=>m.init()));
}
