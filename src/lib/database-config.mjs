// Explicit database selection shared by the application and operator scripts.
// Missing or unexpected names fail closed instead of silently using "test".
/** @param {{ MONGODB_URI?: string, MONGODB_DB_NAME?: string }} env */
export function databaseConfig(env = process.env) {
  const uri = env.MONGODB_URI;
  const dbName = env.MONGODB_DB_NAME;
  if (!uri || !/^mongodb(?:\+srv)?:\/\//.test(uri)) {
    throw new Error("MONGODB_URI is missing or invalid");
  }
  if (!dbName || !["siteledger_dev", "siteledger_test", "siteledger_prod"].includes(dbName)) {
    throw new Error("MONGODB_DB_NAME must be siteledger_dev, siteledger_test or siteledger_prod");
  }
  return { uri, dbName };
}
