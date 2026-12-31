import "server-only";
import mongoose from "mongoose";
mongoose.set("bufferCommands", false);
let connection: Promise<typeof mongoose> | undefined;
export async function connectDB() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("Database not configured");
  if (mongoose.connection.readyState === 1) return mongoose;
  connection ??= mongoose.connect(uri,{serverSelectionTimeoutMS:5000,maxPoolSize:10}).catch(error=>{
    connection=undefined;
    throw error;
  });
  return connection;
}
