import "server-only";
import mongoose from "mongoose";
import { databaseConfig } from "./database-config.mjs";
import {ensureAuthIndexes} from "../modules/auth/models";
import {ensureFinanceIndexes} from "../modules/finance/models";
import {ensureAttendanceIndexes} from "../modules/attendance/models";
import {ensureLaborIndexes} from "../modules/labor/models";
import {ensureMasterIndexes} from "../modules/masters/models";
import {ensureBillingIndexes} from "../modules/billing/models";
import {ensurePlatformIndexes} from "../modules/platform/models";

mongoose.set("bufferCommands", false);
let connecting: Promise<typeof mongoose> | undefined;
let initializedDb: typeof mongoose.connection.db;

export async function connectDB() {
  const { uri, dbName } = databaseConfig();
  if (mongoose.connection.readyState === 1 && initializedDb === mongoose.connection.db && mongoose.connection.name === dbName) {
    return mongoose;
  }
  if (!connecting) {
    connecting = (async () => {
      if (mongoose.connection.readyState !== 1) {
        await mongoose.connect(uri,{dbName,serverSelectionTimeoutMS:5000,maxPoolSize:10,autoCreate:false,autoIndex:false});
      }
      if (mongoose.connection.name !== dbName) throw new Error("Connected database does not match configuration");
      await Promise.all([ensureAuthIndexes(),ensurePlatformIndexes(),ensureBillingIndexes(),ensureMasterIndexes(),ensureLaborIndexes(),ensureAttendanceIndexes(),ensureFinanceIndexes()]);
      initializedDb=mongoose.connection.db;
      return mongoose;
    })().finally(()=>{connecting=undefined;});
  }
  return connecting;
}
