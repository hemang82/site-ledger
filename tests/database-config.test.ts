import mongoose from "mongoose";
import { describe, expect, it } from "vitest";
import { databaseConfig } from "../src/lib/database-config.mjs";

const uri = "mongodb://localhost:27017/?replicaSet=example";

describe("explicit SiteLedger database selection", () => {
  it.each(["siteledger_dev", "siteledger_test", "siteledger_prod"])("selects %s independently of the URI", dbName => {
    expect(databaseConfig({ MONGODB_URI: uri, MONGODB_DB_NAME: dbName })).toEqual({ uri, dbName });
  });

  it.each([undefined, "", "test", "admin", "siteledger_dev "])("refuses an unsafe or missing database name: %s", dbName => {
    expect(() => databaseConfig({ MONGODB_URI: uri, MONGODB_DB_NAME: dbName })).toThrow("MONGODB_DB_NAME");
  });

  it("passes an explicit database override to the MongoDB driver", async () => {
    const config = databaseConfig({ MONGODB_URI: "mongodb://localhost:27017/test", MONGODB_DB_NAME: "siteledger_dev" });
    const client = new mongoose.mongo.MongoClient(config.uri);
    expect(client.db(config.dbName).databaseName).toBe("siteledger_dev");
    await client.close();
  });

  it("requires a MongoDB URI without exposing the invalid value", () => {
    expect(() => databaseConfig({ MONGODB_DB_NAME: "siteledger_dev", MONGODB_URI: "invalid" })).toThrow("MONGODB_URI is missing or invalid");
  });
});
