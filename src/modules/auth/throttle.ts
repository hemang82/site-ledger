import "server-only";
import {Throttle} from "./models";
import {digestToken} from "./crypto";
export async function limit(scope:string,identifier:string,max:number){
  const window=Math.floor(Date.now()/300000);
  const id=digestToken(scope+":"+identifier+":"+window);
  const entry=await Throttle.findOneAndUpdate({_id:id},{$inc:{count:1},$setOnInsert:{expiresAt:new Date((window+2)*300000)}},{upsert:true,new:true});
  return entry.count<=max;
}
