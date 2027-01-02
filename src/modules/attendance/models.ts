import "server-only";
import {Schema,model,models,type Model,type InferSchemaType} from "mongoose";
import {ensureModelIndexes} from "../../lib/model-indexes";
import {nameSchema} from "../auth/validation";
import {cleanText,dateOnlySchema} from "../masters/policy";
import {maxRatePaise,tradeChoice} from "../labor/policy";
import {attendanceStatuses,maxDayWagePaise,maxOtHalfHours,wagePaise} from "./policy";
const oid=Schema.Types.ObjectId;
const integer=(min:number,max:number)=>({type:Number,required:true,min,max,validate:Number.isSafeInteger});
const schema=new Schema({
 organizationId:{type:oid,ref:"Organization",required:true,immutable:true},
 workerId:{type:oid,ref:"Worker",required:true,immutable:true},
 date:{type:String,required:true,immutable:true,validate:(v:string)=>dateOnlySchema.safeParse(v).success},
 siteId:{type:oid,ref:"Site",required:true},
 workerNameSnapshot:{type:String,required:true,immutable:true,validate:(v:string)=>nameSchema(120).safeParse(v).success},
 workerRevisionSnapshot:{...integer(1,999999999),immutable:true},
 // Optional for legacy marks. New marks freeze the worker's trade (standard code or custom trade ID).
 tradeKeySnapshot:{type:String,immutable:true,validate:(v:string)=>tradeChoice.safeParse(v).success},
 rateSnapshotPaise:{...integer(1,maxRatePaise),immutable:true},
 otRateSnapshotPaise:{...integer(0,maxRatePaise),immutable:true},
 status:{type:String,enum:attendanceStatuses,required:true},
 otHalfHours:integer(0,maxOtHalfHours),
 wagePaise:integer(0,maxDayWagePaise),
 remark:{type:String,default:"",validate:(v:string)=>cleanText(300).safeParse(v).success},
 revision:{...integer(1,999999999),default:1},
 createdBy:{type:oid,ref:"User",required:true,immutable:true},updatedBy:{type:oid,ref:"User",required:true},
},{timestamps:true,autoCreate:false,autoIndex:false});
schema.index({organizationId:1,date:1,workerId:1},{unique:true});
schema.index({organizationId:1,siteId:1,date:1});
schema.index({organizationId:1,workerId:1,date:1});
schema.pre("validate",function(){
 if(this.wagePaise!==wagePaise(this.status,this.rateSnapshotPaise,this.otRateSnapshotPaise,this.otHalfHours))this.invalidate("wagePaise","Invalid calculated wage");
});
export const Attendance=(models.Attendance??model("Attendance",schema,"attendance")) as unknown as Model<InferSchemaType<typeof schema>>;
export async function ensureAttendanceIndexes(){await ensureModelIndexes(Attendance);}
