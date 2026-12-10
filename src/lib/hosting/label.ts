import "server-only";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { hostSubmissions, questions, users } from "@/db/schema";

/** 이용자 출제 질문(origin='user')의 출제자 닉네임. 공식 질문·출제자 없음은 맵에 없다. */
export async function getHostLabels(questionIds: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (questionIds.length === 0) return out;
  const rows = await db
    .select({ id: questions.id, name: users.displayName })
    .from(questions)
    .innerJoin(users, eq(users.id, questions.createdBy))
    .where(and(inArray(questions.id, questionIds), eq(questions.origin, "user")));
  for (const r of rows) out.set(r.id, r.name);
  return out;
}

/** 승인되어 공개된 출제 수 (심사 중·반려·철회 제외) */
export async function countApprovedHosted(userId: string): Promise<number> {
  const [r] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(hostSubmissions)
    .where(and(eq(hostSubmissions.hostId, userId), eq(hostSubmissions.status, "approved")));
  return Number(r?.n ?? 0);
}

export const hostLabelText = (name: string) => `출제: ${name}`;
