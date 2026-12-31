import mongoose from "mongoose";
import { databaseConfig } from "../src/lib/database-config.mjs";

try {
  const { uri, dbName } = databaseConfig();
  await mongoose.connect(uri, { dbName, serverSelectionTimeoutMS: 5000, maxPoolSize: 2 });
  await mongoose.connection.db.command({ ping: 1 });
  if (mongoose.connection.name !== dbName) throw new Error("Unexpected database");
  console.log("MongoDB connection and ping passed for " + dbName + ". No records written.");
} catch {
  console.error("Database connection check failed. Verify URI, database name, database-user credentials, network access and cluster status. Credentials are not printed.");
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
