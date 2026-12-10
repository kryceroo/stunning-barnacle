import "server-only";
import { and, desc, eq, gte, inArray, isNotNull, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { abuseFlags, forecasts, sessions, users } from "@/db/schema";
import {
  ABUSE_THRESHOLDS, detectCoordinatedForecasts, detectSignupBursts, detectSignupClusters,
  type NewFlag,
} from "./abuse-logic";

export type ScanResult = { created: number; skippedDuplicates: number; byReason: Record<string, number> };

/** 휴리스틱 스캔. 같은 사용자·같은 사유로 open 플래그가 있으면 새로 만들지 않는다 */
export async function runAbuseScan(): Promise<ScanResult> {
  const found: NewFlag[] = [];

  // ① 가입 IP 군집
  const signups = await db.select({ id: users.id, signupIp: users.signupIp, createdAt: users.createdAt })
    .from(users).where(isNotNull(users.signupIp));
  found.push(...detectSignupClusters(signups));

  // ② 같은 세션 IP 공유 계정의 동시각·유사 확률 예측
  const sess = await db.selectDistinct({ ip: sessions.ip, userId: sessions.userId })
    .from(sessions).where(isNotNull(sessions.ip));
  const ipUsers = new Map<string, string[]>();
  for (const s of sess) {
    if (!s.ip) continue;
    ipUsers.set(s.ip, [...(ipUsers.get(s.ip) ?? []), s.userId]);
  }
  for (const [ip, ids] of ipUsers) if (ids.length < 2) ipUsers.delete(ip);
  const sharedUserIds = [...new Set([...ipUsers.values()].flat())];
  if (sharedUserIds.length) {
    const rows = await db.select({
      userId: forecasts.userId, questionId: forecasts.questionId,
      probability: forecasts.probability, createdAt: forecasts.createdAt,
    }).from(forecasts).where(inArray(forecasts.userId, sharedUserIds));
    found.push(...detectCoordinatedForecasts(ipUsers, rows));
  }

  // ③ 가입 직후 대량 예측 (가입 후 1시간 안의 예측만 조회)
  const burstRows = await db.select({
    userId: forecasts.userId, questionId: forecasts.questionId,
    probability: forecasts.probability, createdAt: forecasts.createdAt,
  }).from(forecasts).innerJoin(users, eq(users.id, forecasts.userId))
    .where(and(
      gte(forecasts.createdAt, users.createdAt),
      sql`${forecasts.createdAt} <= ${users.createdAt} + interval '1 hour'`,
    ));
  const burstUsers = await db.select({ id: users.id, createdAt: users.createdAt }).from(users)
    .where(inArray(users.id, [...new Set(burstRows.map((r) => r.userId))].length
      ? [...new Set(burstRows.map((r) => r.userId))] : ["00000000-0000-0000-0000-000000000000"]));
  found.push(...detectSignupBursts(burstUsers, burstRows));

  // 중복 방지: 기존 open 플래그
  const open = await db.select({ userId: abuseFlags.userId, reason: abuseFlags.reason })
    .from(abuseFlags).where(eq(abuseFlags.status, "open"));
  const existing = new Set(open.map((f) => `${f.userId}|${f.reason}`));
  const toInsert: NewFlag[] = [];
  let skipped = 0;
  for (const f of found) {
    const k = `${f.userId}|${f.reason}`;
    if (existing.has(k)) { skipped++; continue; }
    existing.add(k);
    toInsert.push(f);
  }
  const byReason: Record<string, number> = {};
  if (toInsert.length) {
    await db.insert(abuseFlags).values(toInsert.map((f) => ({
      userId: f.userId, reason: f.reason, details: { ...f.details, thresholds: ABUSE_THRESHOLDS },
    })));
    for (const f of toInsert) byReason[f.reason] = (byReason[f.reason] ?? 0) + 1;
  }
  return { created: toInsert.length, skippedDuplicates: skipped, byReason };
}

export type FlagRow = {
  id: string; userId: string; displayName: string; email: string; banned: boolean;
  reason: string; details: Record<string, unknown>; status: "open" | "dismissed" | "confirmed"; createdAt: Date;
};

export async function listFlags(status?: "open" | "dismissed" | "confirmed"): Promise<FlagRow[]> {
  return db.select({
    id: abuseFlags.id, userId: abuseFlags.userId, displayName: users.displayName, email: users.email,
    banned: users.banned, reason: abuseFlags.reason, details: abuseFlags.details,
    status: abuseFlags.status, createdAt: abuseFlags.createdAt,
  }).from(abuseFlags).innerJoin(users, eq(users.id, abuseFlags.userId))
    .where(status ? eq(abuseFlags.status, status) : undefined)
    .orderBy(desc(abuseFlags.createdAt)).limit(300);
}

export async function setFlagStatus(id: string, status: "open" | "dismissed" | "confirmed"): Promise<void> {
  await db.update(abuseFlags).set({ status }).where(eq(abuseFlags.id, id));
}

/** 관리자 계정은 차단 불가. 차단 시 세션도 삭제해 즉시 로그아웃 */
export async function banUser(userId: string): Promise<{ ok: true } | { ok: false; message: string }> {
  const [u] = await db.select({ role: users.role }).from(users).where(eq(users.id, userId)).limit(1);
  if (!u) return { ok: false, message: "사용자를 찾을 수 없습니다" };
  if (u.role === "admin") return { ok: false, message: "관리자 계정은 차단할 수 없습니다" };
  await db.update(users).set({ banned: true }).where(eq(users.id, userId));
  await db.delete(sessions).where(eq(sessions.userId, userId));
  return { ok: true };
}

export async function unbanUser(userId: string): Promise<void> {
  await db.update(users).set({ banned: false }).where(eq(users.id, userId));
}

export async function countOpenFlags(): Promise<number> {
  const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(abuseFlags).where(eq(abuseFlags.status, "open"));
  return r.n;
}

/** 리그·순위·경품 제외 대상: 차단 사용자 또는 open/confirmed 어뷰징 플래그 보유 (dismissed 는 제외 아님) */
export async function isExcludedFromLeague(userId: string): Promise<boolean> {
  const [u] = await db.select({ banned: users.banned }).from(users).where(eq(users.id, userId)).limit(1);
  if (u?.banned) return true;
  const [f] = await db.select({ id: abuseFlags.id }).from(abuseFlags)
    .where(and(eq(abuseFlags.userId, userId), ne(abuseFlags.status, "dismissed"))).limit(1);
  return !!f;
}

/** 여러 사용자 중 제외 대상 id 집합 (일괄 조회용) */
export async function excludedFromLeagueIds(userIds: string[]): Promise<Set<string>> {
  const out = new Set<string>();
  if (!userIds.length) return out;
  const banned = await db.select({ id: users.id }).from(users).where(and(inArray(users.id, userIds), eq(users.banned, true)));
  banned.forEach((b) => out.add(b.id));
  const flagged = await db.select({ id: abuseFlags.userId }).from(abuseFlags)
    .where(and(inArray(abuseFlags.userId, userIds), ne(abuseFlags.status, "dismissed")));
  flagged.forEach((f) => out.add(f.id));
  return out;
}
