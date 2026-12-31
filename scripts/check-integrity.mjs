import mongoose from "mongoose";
import { databaseConfig } from "../src/lib/database-config.mjs";
import { checkRelationships } from "../src/lib/database-integrity.mjs";

let client;
try {
  const {uri, dbName} = databaseConfig();
  client = new mongoose.mongo.MongoClient(uri, {serverSelectionTimeoutMS: 5000, maxPoolSize: 2});
  await client.connect();
  const results = await checkRelationships(client.db(dbName));
  console.table(results);
  if (Object.values(results).some(count => count !== 0)) {
    console.error("Relationship inconsistencies detected. No records changed.");
    process.exitCode = 1;
  } else {
    console.log("Relationship checks passed for " + dbName + ". No records changed. An empty DB can pass.");
  }
} catch {
  console.error("Relationship check unavailable; verify private database configuration and access.");
  process.exitCode = 1;
} finally {
  await client?.close();
}
