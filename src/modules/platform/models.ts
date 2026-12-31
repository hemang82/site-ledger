import "server-only";
import {Schema,model,models,type Model,type InferSchemaType} from "mongoose";
import {ensureModelIndexes} from "../../lib/model-indexes";
import {emailSchema,nameSchema} from "../auth/validation";
const oid=Schema.Types.ObjectId;
const ownerInviteSchema=new Schema({
 email:{type:String,required:true,unique:true,trim:true,lowercase:true,validate:(value:string)=>emailSchema.safeParse(value).success},company:{type:String,required:true,trim:true,validate:(value:string)=>nameSchema(120).safeParse(value).success},tokenHash:{type:String,required:true,unique:true,match:/^[a-f0-9]{64}$/},
 expiresAt:{type:Date,required:true},invitedBy:{type:oid,ref:"User",required:true}
},{timestamps:true});
ownerInviteSchema.index({expiresAt:1},{expireAfterSeconds:0});
const platformAuditSchema=new Schema({
 actorId:{type:oid,ref:"User",required:true,index:true},action:{type:String,required:true},entityId:{type:oid,required:true},
 details:{type:Schema.Types.Mixed}
},{timestamps:true});
function getModel<S extends Schema>(name:string,schema:S,collection:string):Model<InferSchemaType<S>> {
 schema.set("autoCreate",false);schema.set("autoIndex",false);
 return (models[name]??model(name,schema,collection)) as unknown as Model<InferSchemaType<S>>;
}
export const OwnerInvite=getModel("OwnerInvite",ownerInviteSchema,"owner_invitations");
export const PlatformAudit=getModel("PlatformAudit",platformAuditSchema,"platform_audit_logs");
export async function ensurePlatformIndexes(){await Promise.all([OwnerInvite,PlatformAudit].map(ensureModelIndexes));}
