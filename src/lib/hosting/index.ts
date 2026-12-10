/**
 * 이용자 출제 사용자측 백엔드 계약 — 팀원1 구현 (5차). 정책 상수·자격 판정은 @/lib/policy/hosting (팀장 소유).
 * 원칙: 출제자는 판정하지 않는다(운영팀만) / 자기 질문에 예측 불가 / 경품 문구 금지 / 승인 전에는 draft 로 비공개.
 */
import { and, desc, eq, inArray, isNull, ne, notInArray, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  abuseFlags, categoryEnum, forecasts, hostRights, hostSubmissions, questionReports, questionScores, questions, users, xpEvents,
} from "@/db/schema";
import type { Category } from "@/db/schema";
import { isGuardianRestricted } from "@/lib/policy/age";
import { HOST, hostEligibility, validateHostSchedule } from "@/lib/policy/hosting";
import type { HostEligibility, HostFacts } from "@/lib/policy/hosting";
import { checkHostedQuestionCompliance, checkQuestionCompliance } from "@/lib/compliance";
import { findSimilarQuestions } from "@/lib/questions/similar";
import { awardXp } from "@/lib/gamification";
import { weekRange, weekStartKst } from "@/lib/gamification/rules";
import { baseSlug, slugCandidate, validateQuestionFields } from "@/lib/admin/questions-logic";

export type HostStatus = {
  rights: "none" | "active" | "suspended";
  suspendedReason: string | null;
  eligibility: HostEligibility;
  quota: { usedThisWeek: number; weeklyLimit: number; pending: number; pendingLimit: number };
  /** rights==='active' && 자격 유지 && 한도 여유 */
  canSubmit: boolean;
};
export type HostQuestionInput = {
  title: string; description: string; category: string;
  resolutionCriteria: string; resolutionSource: string;
  openAt: Date; closeAt: Date; resolveBy: Date;
};
export type HostedSubmissionRow = {
  submissionId: string; questionId: string; slug: string; title: string;
  status: "submitted" | "approved" | "rejected" | "withdrawn"; reviewNote: string | null; createdAt: Date;
  /** 공개된 뒤 참여자 수(출제자 제외 distinct) */
  participants: number;
};
export type ReportReason = "defamation" | "election" | "illegal" | "misleading" | "other";


const DAY = 86400e3;
/** 이 점수 이상으로 제목이 비슷한 (철회·반려되지 않은) 질문이 있으면 제출 차단 */
export const HOST_DUPLICATE_SCORE = 0.7;
const REPORT_DETAIL_MAX = 500;
const REPORT_REASONS: readonly ReportReason[] = ["defamation", "election", "illegal", "misleading", "other"];

/** 어뷰징 플래그(기각 제외) 가 있는가 */
const openFlagCondition = (userIdCol: typeof users.id) =>
  sql`exists (select 1 from ${abuseFlags} af where af.user_id = ${userIdCol} and af.status <> 'dismissed')`;

async function loadFacts(userId: string, now: Date): Promise<HostFacts | null> {
  const [u] = await db.select({
    birthYear: users.birthYear, guardianStatus: users.guardianStatus, banned: users.banned, createdAt: users.createdAt,
  }).from(users).where(eq(users.id, userId)).limit(1);
  if (!u) return null;
  const [flag] = await db.select({ n: sql<number>`count(*)::int` }).from(abuseFlags)
    .where(and(eq(abuseFlags.userId, userId), ne(abuseFlags.status, "dismissed")));
  const [sc] = await db.select({
    n: sql<number>`count(*)::int`, mean: sql<number | null>`avg(${questionScores.brier})::float8`,
  }).from(questionScores)
    .innerJoin(questions, eq(questions.id, questionScores.questionId))
    .where(and(eq(questionScores.userId, userId), eq(questions.status, "resolved")));
  return {
    birthYear: u.birthYear,
    guardianStatus: u.guardianStatus,
    banned: u.banned,
    hasOpenFlag: Number(flag?.n ?? 0) > 0,
    resolvedCount: Number(sc?.n ?? 0),
    meanBrier: sc?.mean == null ? null : Number(sc.mean),
    accountAgeDays: (now.getTime() - u.createdAt.getTime()) / DAY,
  };
}

async function loadQuota(userId: string, now: Date): Promise<HostStatus["quota"]> {
  const week = weekStartKst(now);
  const [r] = await db.select({
    used: sql<number>`count(*) filter (where ${hostSubmissions.weekStart} = ${week})::int`,
    pending: sql<number>`count(*) filter (where ${hostSubmissions.status} = 'submitted')::int`,
  }).from(hostSubmissions).where(eq(hostSubmissions.hostId, userId));
  return {
    usedThisWeek: Number(r?.used ?? 0), weeklyLimit: HOST.weeklySubmissions,
    pending: Number(r?.pending ?? 0), pendingLimit: HOST.maxPendingSubmissions,
  };
}

/** 자격 충족 시 host_rights(source=auto) 부여. 정지·차단·미충족이면 no-op (정지는 자동으로 풀리지 않는다) */
export async function ensureHostRights(userId: string, now: Date = new Date()): Promise<void> {
  const [existing] = await db.select({ status: hostRights.status }).from(hostRights).where(eq(hostRights.userId, userId)).limit(1);
  if (existing) return; // active 는 그대로, suspended 는 운영자만 해제
  const facts = await loadFacts(userId, now);
  if (!facts || !hostEligibility(facts, now).ok) return;
  await db.insert(hostRights).values({ userId, status: "active", source: "auto", grantedAt: now }).onConflictDoNothing();
}

/** 현재 자격·권한·한도. 자격 충족 + 권한 행 없음 + 정지 아님이면 자동 부여 후 반환 */
export async function getHostStatus(userId: string, now: Date = new Date()): Promise<HostStatus> {
  await ensureHostRights(userId, now);
  const [rights] = await db.select().from(hostRights).where(eq(hostRights.userId, userId)).limit(1);
  const facts = await loadFacts(userId, now);
  const eligibility: HostEligibility = facts
    ? hostEligibility(facts, now)
    : { ok: false, checks: [] };
  const quota = await loadQuota(userId, now);
  const status = rights?.status === "active" ? "active" : rights?.status === "suspended" ? "suspended" : "none";
  return {
    rights: status,
    suspendedReason: status === "suspended" ? (rights?.suspendedReason ?? null) : null,
    eligibility,
    quota,
    canSubmit: status === "active" && eligibility.ok
      && quota.usedThisWeek < quota.weeklyLimit && quota.pending < quota.pendingLimit,
  };
}

async function uniqueSlug(title: string): Promise<string> {
  const base = baseSlug(title);
  for (let i = 0; i < 12; i++) {
    const cand = slugCandidate(base, i);
    const hit = await db.select({ id: questions.id }).from(questions).where(eq(questions.slug, cand)).limit(1);
    if (!hit.length) return cand;
  }
  return `q-${crypto.randomUUID().slice(0, 8)}`;
}

type SubmitResult = { ok: true; questionId: string; slug: string } | { ok: false; errors: string[] };

/**
 * 제출: 권한·자격(제출 시점에 항상 재검사)·주간 한도·대기 한도·일정·준법·유사 질문 중복 검사 후
 * draft 질문(origin='user', createdBy) + host_submissions 생성. 사용자별 advisory lock 으로 한도 경쟁을 직렬화한다.
 */
export async function submitHostedQuestion(userId: string, input: HostQuestionInput, now: Date = new Date()): Promise<SubmitResult> {
  const errors: string[] = [];
  await ensureHostRights(userId, now); // 권한 행이 없고 자격이 되면 자동 부여
  const [r2] = await db.select().from(hostRights).where(eq(hostRights.userId, userId)).limit(1);
  if (!r2) return { ok: false, errors: ["출제 권한이 없습니다. 자격 조건을 먼저 충족해 주세요."] };
  if (r2.status !== "active") return { ok: false, errors: ["출제 권한이 정지되어 있습니다. 운영팀에 문의해 주세요."] };

  const facts = await loadFacts(userId, now);
  const elig = facts ? hostEligibility(facts, now) : null;
  if (!elig || !elig.ok) {
    const failed = elig?.checks.filter((c) => !c.ok).map((c) => `${c.label}: ${c.current} (필요: ${c.need})`) ?? [];
    return { ok: false, errors: ["출제 자격을 충족하지 못합니다.", ...failed] };
  }

  const title = input.title.trim();
  const description = input.description.trim();
  const resolutionCriteria = input.resolutionCriteria.trim();
  const resolutionSource = input.resolutionSource.trim();
  if (!(categoryEnum.enumValues as readonly string[]).includes(input.category)) errors.push("분류를 선택해 주세요");
  errors.push(...validateQuestionFields({ title, description, resolutionCriteria, resolutionSource }));
  const dates = [input.openAt, input.closeAt, input.resolveBy];
  if (dates.some((d) => !(d instanceof Date) || Number.isNaN(d.getTime()))) errors.push("날짜 형식이 올바르지 않습니다");
  else {
    const e = validateHostSchedule({ openAt: input.openAt, closeAt: input.closeAt, resolveBy: input.resolveBy }, now);
    if (e) errors.push(e);
  }
  const fields = { title, description, resolutionCriteria, resolutionSource };
  const issues = [
    ...checkQuestionCompliance(fields).issues,
    ...checkHostedQuestionCompliance(fields),
  ];
  for (const m of new Set(issues.map((i) => i.message))) errors.push(m);
  if (errors.length) return { ok: false, errors };

  // 유사 질문 중복 (철회·반려된 이용자 제출은 무시)
  const similar = (await findSimilarQuestions(title, { limit: 10 })).filter((s) => s.score >= HOST_DUPLICATE_SCORE);
  if (similar.length) {
    const dead = await db.select({ qid: hostSubmissions.questionId }).from(hostSubmissions)
      .where(and(inArray(hostSubmissions.questionId, similar.map((s) => s.id)), inArray(hostSubmissions.status, ["withdrawn", "rejected"])));
    const deadIds = new Set(dead.map((d) => d.qid));
    const live = similar.filter((s) => !deadIds.has(s.id));
    if (live.length) return { ok: false, errors: [`이미 비슷한 질문이 있습니다: "${live[0].title}"`] };
  }

  const week = weekStartKst(now);
  const out = await db.transaction(async (tx): Promise<SubmitResult> => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"host:" + userId}))`);
    const [q] = await tx.select({
      used: sql<number>`count(*) filter (where ${hostSubmissions.weekStart} = ${week})::int`,
      pending: sql<number>`count(*) filter (where ${hostSubmissions.status} = 'submitted')::int`,
    }).from(hostSubmissions).where(eq(hostSubmissions.hostId, userId));
    if (Number(q?.used ?? 0) >= HOST.weeklySubmissions) return { ok: false, errors: [`이번 주 제출 한도(${HOST.weeklySubmissions}건)를 모두 사용했습니다.`] };
    if (Number(q?.pending ?? 0) >= HOST.maxPendingSubmissions) return { ok: false, errors: [`심사 대기 중인 질문이 ${HOST.maxPendingSubmissions}건입니다. 심사가 끝난 뒤 제출해 주세요.`] };

    let slug = await uniqueSlug(title);
    for (let attempt = 0; ; attempt++) {
      try {
        const inserted = await tx.transaction(async (sp) => {
          const [row] = await sp.insert(questions).values({
            slug, title, description, category: input.category as Category, resolutionCriteria, resolutionSource,
            status: "draft", openAt: input.openAt, closeAt: input.closeAt, resolveBy: input.resolveBy,
            createdBy: userId, origin: "user",
          }).returning({ id: questions.id, slug: questions.slug });
          await sp.insert(hostSubmissions).values({ hostId: userId, questionId: row.id, status: "submitted", weekStart: week });
          return row;
        });
        return { ok: true, questionId: inserted.id, slug: inserted.slug };
      } catch (e) {
        if (attempt >= 3 || !String((e as { message?: string })?.message ?? e).includes("questions_slug_unique")) throw e;
        slug = `q-${crypto.randomUUID().slice(0, 8)}`;
      }
    }
  });
  return out;
}

/**
 * 심사 전(submitted)일 때만 철회 → withdrawn. 질문 행은 삭제하지 않고 draft + hiddenAt 로 보존한다
 * (host_submissions 가 질문 삭제 시 cascade 로 사라져 주간 한도를 우회할 수 있고, 감사 기록이 필요하기 때문).
 */
export async function withdrawSubmission(userId: string, submissionId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  return db.transaction(async (tx) => {
    const [sub] = await tx.select().from(hostSubmissions)
      .where(and(eq(hostSubmissions.id, submissionId), eq(hostSubmissions.hostId, userId))).for("update").limit(1);
    if (!sub) return { ok: false as const, error: "제출 내역을 찾을 수 없습니다." };
    if (sub.status !== "submitted") return { ok: false as const, error: "심사가 시작된 뒤에는 철회할 수 없습니다." };
    await tx.update(hostSubmissions).set({ status: "withdrawn" }).where(eq(hostSubmissions.id, submissionId));
    await tx.update(questions).set({ hiddenAt: new Date(), hiddenReason: "출제자 철회" })
      .where(and(eq(questions.id, sub.questionId), eq(questions.status, "draft")));
    return { ok: true as const };
  });
}

/** 질문별 참여자 수: 서로 다른 예측자 (출제자·차단·보호자 제한·어뷰징 플래그 사용자 제외) */
async function countParticipants(questionIds: string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (questionIds.length === 0) return out;
  const rows = await db.select({ qid: forecasts.questionId, n: sql<number>`count(distinct ${forecasts.userId})::int` })
    .from(forecasts)
    .innerJoin(users, eq(users.id, forecasts.userId))
    .innerJoin(questions, eq(questions.id, forecasts.questionId))
    .where(and(
      inArray(forecasts.questionId, questionIds),
      sql`${forecasts.userId} is distinct from ${questions.createdBy}`,
      eq(users.banned, false),
      notInArray(users.guardianStatus, ["pending", "rejected"]),
      sql`not ${openFlagCondition(users.id)}`,
    ))
    .groupBy(forecasts.questionId);
  for (const r of rows) out.set(r.qid, Number(r.n));
  return out;
}

export async function listMySubmissions(userId: string): Promise<HostedSubmissionRow[]> {
  const rows = await db.select({
    submissionId: hostSubmissions.id, questionId: questions.id, slug: questions.slug, title: questions.title,
    status: hostSubmissions.status, reviewNote: hostSubmissions.reviewNote, createdAt: hostSubmissions.createdAt,
    qStatus: questions.status,
  }).from(hostSubmissions)
    .innerJoin(questions, eq(questions.id, hostSubmissions.questionId))
    .where(eq(hostSubmissions.hostId, userId))
    .orderBy(desc(hostSubmissions.createdAt), desc(hostSubmissions.id));
  const published = rows.filter((r) => r.status === "approved" && r.qStatus !== "draft").map((r) => r.questionId);
  const counts = await countParticipants(published);
  return rows.map((r) => ({
    submissionId: r.submissionId, questionId: r.questionId, slug: r.slug, title: r.title,
    reviewNote: r.reviewNote, createdAt: r.createdAt,
    status: r.status as HostedSubmissionRow["status"],
    participants: counts.get(r.questionId) ?? 0,
  }));
}

/** 질문 신고. 사용자당 질문당 1건. 서로 다른 신고자(미처리 신고) HOST.reportAutoHide 명 누적 시 questions.hiddenAt 설정 */
export async function reportQuestion(userId: string, questionId: string, reason: ReportReason, detail: string): Promise<{ ok: true; autoHidden: boolean } | { ok: false; error: string }> {
  if (!REPORT_REASONS.includes(reason)) return { ok: false, error: "신고 사유를 선택해 주세요." };
  const [u] = await db.select({ banned: users.banned, guardianStatus: users.guardianStatus }).from(users).where(eq(users.id, userId)).limit(1);
  if (!u || u.banned) return { ok: false, error: "신고할 수 없는 계정입니다." };
  if (isGuardianRestricted(u.guardianStatus)) return { ok: false, error: "보호자 동의가 완료되기 전에는 신고할 수 없습니다." };
  const text = detail.trim().slice(0, REPORT_DETAIL_MAX);

  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"report:" + questionId}))`);
    const [q] = await tx.select({ status: questions.status, createdBy: questions.createdBy, hiddenAt: questions.hiddenAt })
      .from(questions).where(eq(questions.id, questionId)).limit(1);
    if (!q || q.status === "draft") return { ok: false as const, error: "질문을 찾을 수 없습니다." };
    if (q.createdBy === userId) return { ok: false as const, error: "내가 출제한 질문은 신고할 수 없습니다." };
    const ins = await tx.insert(questionReports).values({ questionId, reporterId: userId, reason, detail: text })
      .onConflictDoNothing().returning({ id: questionReports.id });
    if (ins.length === 0) return { ok: false as const, error: "이미 신고한 질문입니다." };
    const [c] = await tx.select({ n: sql<number>`count(distinct ${questionReports.reporterId})::int` }).from(questionReports)
      .where(and(eq(questionReports.questionId, questionId), eq(questionReports.status, "open")));
    let autoHidden = false;
    if (Number(c?.n ?? 0) >= HOST.reportAutoHide && q.hiddenAt === null) {
      await tx.update(questions).set({ hiddenAt: new Date(), hiddenReason: "신고 누적 자동 임시 비공개" })
        .where(and(eq(questions.id, questionId), isNull(questions.hiddenAt)));
      autoHidden = true;
    }
    return { ok: true as const, autoHidden };
  });
}

/**
 * 출제자 XP: 승인·공개된 사용자 질문(비공개 아님)의 참여자 ≥ HOST.xpMinParticipants 이면 질문당 1회 +HOST.xpPerQuestion,
 * 출제자별 주간 상한 HOST.xpWeeklyCap. 차단·플래그·보호자 제한 출제자는 지급하지 않는다. 멱등. awarded = 지급 건수
 */
export async function awardHostXp(now: Date = new Date()): Promise<{ awarded: number }> {
  const cands = await db.select({
    questionId: questions.id, hostId: hostSubmissions.hostId, hostGuardian: users.guardianStatus,
  }).from(hostSubmissions)
    .innerJoin(questions, eq(questions.id, hostSubmissions.questionId))
    .innerJoin(users, eq(users.id, hostSubmissions.hostId))
    .where(and(
      eq(hostSubmissions.status, "approved"),
      eq(questions.origin, "user"),
      inArray(questions.status, ["open", "closed", "resolved"]),
      isNull(questions.hiddenAt),
      sql`not exists (select 1 from ${xpEvents} xe where xe.user_id = ${hostSubmissions.hostId} and xe.kind = 'host' and xe.ref_id = ${questions.id}::text)`,
    ))
    .orderBy(questions.openAt, questions.id);
  if (cands.length === 0) return { awarded: 0 };

  const counts = await countParticipants(cands.map((c) => c.questionId));
  const { from, to } = weekRange(weekStartKst(now));
  let awarded = 0;
  for (const c of cands) {
    if ((counts.get(c.questionId) ?? 0) < HOST.xpMinParticipants) continue;
    if (isGuardianRestricted(c.hostGuardian)) continue;
    const [w] = await db.select({ s: sql<number>`coalesce(sum(${xpEvents.xp}), 0)::int` }).from(xpEvents)
      .where(and(eq(xpEvents.userId, c.hostId), eq(xpEvents.kind, "host"),
        sql`${xpEvents.createdAt} >= ${from.toISOString()}::timestamptz and ${xpEvents.createdAt} < ${to.toISOString()}::timestamptz`));
    const room = HOST.xpWeeklyCap - Number(w?.s ?? 0);
    if (room <= 0) continue;
    if (await awardXp(c.hostId, "host", c.questionId, Math.min(HOST.xpPerQuestion, room), now)) awarded++;
  }
  return { awarded };
}
