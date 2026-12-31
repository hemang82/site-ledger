import "server-only";
import {Schema,model,models,type Model,type InferSchemaType} from "mongoose";
const oid=Schema.Types.ObjectId;
const ownerInviteSchema=new Schema({
 email:{type:String,required:true,unique:true},company:{type:String,required:true},tokenHash:{type:String,required:true,unique:true},
 expiresAt:{type:Date,required:true},invitedBy:{type:oid,required:true}
},{timestamps:true});
ownerInviteSchema.index({expiresAt:1},{expireAfterSeconds:0});
const platformAuditSchema=new Schema({
 actorId:{type:oid,required:true,index:true},action:{type:String,required:true},entityId:{type:oid,required:true},
 details:{type:Schema.Types.Mixed}
},{timestamps:true});
function getModel<S extends Schema>(name:string,schema:S,collection:string):Model<InferSchemaType<S>> {
 return (models[name]??model(name,schema,collection)) as unknown as Model<InferSchemaType<S>>;
}
export const OwnerInvite=getModel("OwnerInvite",ownerInviteSchema,"owner_invitations");
export const PlatformAudit=getModel("PlatformAudit",platformAuditSchema,"platform_audit_logs");
export async function ensurePlatformIndexes(){await Promise.all([OwnerInvite.init(),PlatformAudit.init()]);}
