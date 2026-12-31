import "server-only";
import mongoose from "mongoose";
import { databaseConfig } from "./database-config.mjs";
mongoose.set("bufferCommands", false);
let connection: Promise<typeof mongoose> | undefined;
export async function connectDB() {
  const { uri, dbName } = databaseConfig();
  if (mongoose.connection.readyState === 1) return mongoose;
  connection ??= mongoose.connect(uri,{dbName,serverSelectionTimeoutMS:5000,maxPoolSize:10}).catch(error=>{
    connection=undefined;
    throw error;
  });
  return connection;
}
