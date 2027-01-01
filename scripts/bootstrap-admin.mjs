import mongoose from "mongoose";
import {databaseConfig} from "../src/lib/database-config.mjs";
import {adminRecord,insertAdmin,SetupError} from "./admin-setup-core.mjs";
let client;
try{
 const {uri,dbName}=databaseConfig();
 const record=adminRecord({
  email:process.env.ADMIN_BOOTSTRAP_EMAIL,password:process.env.ADMIN_BOOTSTRAP_PASSWORD,
  seed:process.env.ADMIN_BOOTSTRAP_TOTP_SECRET,key:process.env.ADMIN_MFA_ENCRYPTION_KEY
 });
 client=new mongoose.mongo.MongoClient(uri,{serverSelectionTimeoutMS:5000,maxPoolSize:2});
 await client.connect();
 await insertAdmin(client,dbName,record);
 console.log("Dedicated platform administrator created. Remove bootstrap password and authenticator secret from the environment.");
}catch(error){
 process.exitCode=1;
 console.error(error instanceof SetupError?error.message:"Administrator bootstrap failed. Check database, replica set, permissions and private configuration. No secrets are printed.");
}finally{await client?.close();}
