import { MongoClient, Db, Collection } from "mongodb";
import { config } from "../config.js";
import {
  COLLECTIONS,
  CallDoc,
  GymTreeDoc,
  NodeDoc,
  PathDoc,
} from "./schema.js";

let client: MongoClient | null = null;
let db: Db | null = null;

export async function connect(): Promise<Db> {
  if (db) return db;
  if (!config.mongoUri) {
    throw new Error(
      "MONGODB_URI is not set (or LOCAL_MODE=1 with no local mongod). See .env.example",
    );
  }
  client = new MongoClient(config.mongoUri, {
    serverSelectionTimeoutMS: 8000,
  });
  await client.connect();
  db = client.db(config.mongoDb);
  return db;
}

export function getDb(): Db {
  if (!db) throw new Error("DB not connected yet — call connect() first");
  return db;
}

export const nodes = (): Collection<NodeDoc> =>
  getDb().collection<NodeDoc>(COLLECTIONS.nodes);
export const paths = (): Collection<PathDoc> =>
  getDb().collection<PathDoc>(COLLECTIONS.paths);
export const calls = (): Collection<CallDoc> =>
  getDb().collection<CallDoc>(COLLECTIONS.calls);
export const gymTrees = (): Collection<GymTreeDoc> =>
  getDb().collection<GymTreeDoc>(COLLECTIONS.gymTrees);

export async function close(): Promise<void> {
  await client?.close();
  client = null;
  db = null;
}
