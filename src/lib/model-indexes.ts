import "server-only";
import type { Connection } from "mongoose";

type IndexedModel = {
  db: Connection;
  collection: { name: string };
  createCollection(): Promise<unknown>;
  createIndexes(): Promise<unknown>;
};

// Explicit initialization only after connection. Cache per actual database
// handle, share concurrent requests and permit retry when initialization fails.
const pending = new WeakMap<object, Map<string, Promise<void>>>();

export async function ensureModelIndexes(model: IndexedModel): Promise<void> {
  const db = model.db.db;
  if (model.db.readyState !== 1 || !db) throw new Error("Database must be connected before index initialization");
  let byName = pending.get(db);
  if (!byName) {
    byName = new Map();
    pending.set(db, byName);
  }
  const key = model.collection.name;
  let initialization = byName.get(key);
  if (!initialization) {
    const cache = byName;
    initialization = (async () => {
      await model.createCollection();
      // Never syncIndexes(): it may drop indexes not defined by this release.
      await model.createIndexes();
    })().catch(error => {
      cache.delete(key);
      throw error;
    });
    cache.set(key, initialization);
  }
  return initialization;
}
