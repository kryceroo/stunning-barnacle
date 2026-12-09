import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");

// dev 핫리로드에서 커넥션이 쌓이지 않도록 전역 캐시
const g = globalThis as unknown as { __pg?: ReturnType<typeof postgres> };
// Supabase transaction pooler(포트 6543)는 prepared statement 를 지원하지 않는다
const isPooler = /:6543\//.test(url) || /pooler\.supabase\.com/.test(url);
const client = g.__pg ?? postgres(url, { max: isPooler ? 1 : 10, prepare: !isPooler });
if (process.env.NODE_ENV !== "production") g.__pg = client;

export const db = drizzle(client, { schema });
export type DB = typeof db;
export { schema };
