import {describe,expect,it,vi} from "vitest";
import type {Connection} from "mongoose";
vi.mock("server-only",()=>({}));
import {ensureModelIndexes} from "../src/lib/model-indexes";
function fakeModel(readyState=1){
 const handle={};
 return {
  db:{db:handle,readyState} as unknown as Connection,
  collection:{name:"test-collection"},
  createCollection:vi.fn(async()=>{}),
  createIndexes:vi.fn(async()=>{})
 };
}
describe("explicit MongoDB schema initialization",()=>{
 it("does not attempt schema initialization while disconnected",async()=>{
  const model=fakeModel(0);
  await expect(ensureModelIndexes(model)).rejects.toThrow("Database must be connected");
  expect(model.createCollection).not.toHaveBeenCalled();
  expect(model.createIndexes).not.toHaveBeenCalled();
 });
 it("creates collections before indexes and shares concurrent calls",async()=>{
  const model=fakeModel();
  const order:string[]=[];
  model.createCollection.mockImplementation(async()=>{order.push("collection")});
  model.createIndexes.mockImplementation(async()=>{order.push("indexes")});
  await Promise.all([ensureModelIndexes(model),ensureModelIndexes(model)]);
  await ensureModelIndexes(model);
  expect(order).toEqual(["collection","indexes"]);
 });
 it("propagates index failure and retries",async()=>{
  const model=fakeModel();
  model.createIndexes.mockRejectedValueOnce(new Error("index failure"));
  await expect(ensureModelIndexes(model)).rejects.toThrow("index failure");
  await expect(ensureModelIndexes(model)).resolves.toBeUndefined();
  expect(model.createIndexes).toHaveBeenCalledTimes(2);
 });
});
