import "server-only";
import { desc, eq, ilike, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { abuseFlags, users } from "@/db/schema";
import { checkMembershipChange, memberAgeInfo, normalizeMemberQuery } from "./members-logic";

export type MemberRow = {
  id: string; email: string; displayName: string; role: "user" | "admin"; birthYear: number | null;
  minAge: number | null; identityVerified: boolean; membership: "free" | "plus"; membershipSince: Date | null;
  banned: boolean; openFlags: number; canSubscribe: boolean; createdAt: Date;
};

/** 이메일·닉네임 부분 일치 검색 (대소문자 무시). 검색어 없으면 최근 가입순 */
export async function listMembers(query?: string | null, limit = 100): Promise<MemberRow[]> {
  const q = normalizeMemberQuery(query);
  const rows = await db.select({
    id: users.id, email: users.email, displayName: users.displayName, role: users.role,
    birthYear: users.birthYear, identityVerifiedAt: users.identityVerifiedAt, membership: users.membership,
    membershipSince: users.membershipSince, banned: users.banned, createdAt: users.createdAt,
    openFlags: sql<number>`(select count(*)::int from ${abuseFlags} where ${abuseFlags.userId} = ${users.id} and ${abuseFlags.status} <> 'dismissed')`,
  }).from(users)
    .where(q ? or(ilike(users.email, q.like), ilike(users.displayName, q.like)) : undefined)
    .orderBy(desc(users.createdAt)).limit(Math.min(Math.max(limit, 1), 200));
  return rows.map(({ identityVerifiedAt, ...r }) => {
    const info = memberAgeInfo({ birthYear: r.birthYear, identityVerifiedAt, membership: r.membership });
    return { ...r, minAge: info.minAge, identityVerified: info.identityVerified, canSubscribe: info.canSubscribe };
  });
}

/**
 * 유료/무료 지정. 호출부(서버 액션)에서 requireAdmin 필수.
 * 유료는 canSubscribe(만 19세+ 본인인증) 통과 시만. 유료는 편의 기능 전용 — 경품·순위·출제권과 무관.
 */
export async function setMembership(
  userId: string, target: "free" | "plus",
): Promise<{ ok: true } | { ok: false; message: string }> {
  if (target !== "free" && target !== "plus") return { ok: false, message: "잘못된 회원 등급입니다" };
  const [u] = await db.select({
    birthYear: users.birthYear, identityVerifiedAt: users.identityVerifiedAt, membership: users.membership,
  }).from(users).where(eq(users.id, userId)).limit(1);
  if (!u) return { ok: false, message: "사용자를 찾을 수 없습니다" };
  const check = checkMembershipChange(u, target);
  if (!check.ok) return { ok: false, message: check.reason };
  if (u.membership === target) return { ok: true };
  await db.update(users).set({
    membership: target, membershipSince: target === "plus" ? new Date() : null,
  }).where(eq(users.id, userId));
  return { ok: true };
}
