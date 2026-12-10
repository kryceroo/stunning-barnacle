import "server-only";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { emailOutbox, hostRights, hostSubmissions, questionReports, questionScores, questions, users } from "@/db/schema";
import { checkHostedQuestionCompliance, checkQuestionCompliance, type ComplianceIssue } from "@/lib/compliance";
import { isGuardianRestricted } from "@/lib/policy/age";
import { annulQuestion, publishQuestion, type AdminResult } from "./questions";
import { checkGrantable, countReasons, planApproval, validateNote, type ReportAction } from "./hosting-logic";

const fail = (message: string, issues?: ComplianceIssue[]): { ok: false; message: string; issues?: ComplianceIssue[] } =>
  ({ ok: false, message, issues });

/** 출제자 실적: 확정된 질문 점수 수와 평균 Brier */
async function hostStats(userIds: string[]): Promise<Map<string, { resolved: number; meanBrier: number | null }>> {
  const out = new Map<string, { resolved: number; meanBrier: number | null }>();
  if (!userIds.length) return out;
  const rows = await db.select({
    userId: questionScores.userId,
    n: sql<number>`count(*)::int`,
    mean: sql<number | null>`avg(${questionScores.brier})::float8`,
  }).from(questionScores).where(inArray(questionScores.userId, userIds)).groupBy(questionScores.userId);
  for (const r of rows) out.set(r.userId, { resolved: r.n, meanBrier: r.mean });
  return out;
}

function recheck(q: { title: string; description: string; resolutionCriteria: string; resolutionSource: string }): ComplianceIssue[] {
  const all = [
    ...checkQuestionCompliance({ title: q.title, description: q.description, resolutionCriteria: q.resolutionCriteria }).issues,
    ...checkHostedQuestionCompliance(q),
  ];
  const seen = new Set<string>();
  return all.filter((i) => { const k = `${i.message}|${i.match ?? ""}`; if (seen.has(k)) return false; seen.add(k); return true; });
}

// ───────────── 심사 큐 ─────────────
export type SubmissionStatus = "submitted" | "approved" | "rejected" | "withdrawn";
export type SubmissionRow = {
  id: string; status: SubmissionStatus; createdAt: Date; reviewedAt: Date | null; reviewNote: string | null;
  hostId: string; hostName: string; hostBanned: boolean; hostRestricted: boolean;
  hostResolved: number; hostMeanBrier: number | null;
  question: {
    id: string; title: string; description: string; category: string; resolutionCriteria: string; resolutionSource: string;
    status: string; openAt: Date; closeAt: Date; resolveBy: Date;
  };
  complianceIssues: ComplianceIssue[];
};

export async function listSubmissionQueue(status: SubmissionStatus | "all" = "submitted"): Promise<SubmissionRow[]> {
  const rows = await db.select({
    s: hostSubmissions, q: questions, hostName: users.displayName, banned: users.banned, guardian: users.guardianStatus,
  }).from(hostSubmissions)
    .innerJoin(questions, eq(questions.id, hostSubmissions.questionId))
    .innerJoin(users, eq(users.id, hostSubmissions.hostId))
    .where(status === "all" ? undefined : eq(hostSubmissions.status, status))
    .orderBy(status === "submitted" ? hostSubmissions.createdAt : desc(hostSubmissions.createdAt)).limit(200);
  const stats = await hostStats([...new Set(rows.map((r) => r.s.hostId))]);
  return rows.map(({ s, q, hostName, banned, guardian }) => ({
    id: s.id, status: s.status as SubmissionStatus, createdAt: s.createdAt, reviewedAt: s.reviewedAt, reviewNote: s.reviewNote,
    hostId: s.hostId, hostName, hostBanned: banned, hostRestricted: isGuardianRestricted(guardian),
    hostResolved: stats.get(s.hostId)?.resolved ?? 0, hostMeanBrier: stats.get(s.hostId)?.meanBrier ?? null,
    question: {
      id: q.id, title: q.title, description: q.description, category: q.category,
      resolutionCriteria: q.resolutionCriteria, resolutionSource: q.resolutionSource,
      status: q.status, openAt: q.openAt, closeAt: q.closeAt, resolveBy: q.resolveBy,
    },
    complianceIssues: s.status === "submitted" ? recheck(q) : [],
  }));
}

/**
 * 승인: 질문을 기존 publishQuestion 경로로 공개(origin 은 'user' 유지). 공개 시각이 과거면 지금으로 당긴다.
 * 준법(운영+이용자 출제 검사)·일정 정책·출제자 상태(차단/보호자 제한)를 다시 검사한다.
 */
export async function approveSubmission(
  adminId: string, submissionId: string, opts: { openAtOverride?: Date | null } = {}, now = new Date(),
): Promise<AdminResult> {
  const [row] = await db.select({ s: hostSubmissions, q: questions, banned: users.banned, guardian: users.guardianStatus })
    .from(hostSubmissions)
    .innerJoin(questions, eq(questions.id, hostSubmissions.questionId))
    .innerJoin(users, eq(users.id, hostSubmissions.hostId))
    .where(eq(hostSubmissions.id, submissionId)).limit(1);
  if (!row) return fail("제출을 찾을 수 없습니다");
  const { s, q } = row;
  if (s.status !== "submitted") return fail("심사 대기 상태가 아닙니다");
  if (q.origin !== "user") return fail("이용자 출제 질문이 아닙니다");
  if (row.banned) return fail("차단된 출제자의 질문은 승인할 수 없습니다. 반려하세요");
  if (isGuardianRestricted(row.guardian)) return fail("보호자 동의가 필요한 출제자의 질문은 승인할 수 없습니다. 반려하세요");
  const issues = recheck(q);
  if (issues.length) return fail("준법 검사를 통과하지 못했습니다. 반려하거나 사유를 확인하세요.", issues);
  const plan = planApproval(q, opts.openAtOverride, now);
  if (!plan.ok) return fail(plan.message);
  if (plan.openAt.getTime() !== q.openAt.getTime()) {
    await db.update(questions).set({ openAt: plan.openAt }).where(and(eq(questions.id, q.id), eq(questions.status, "draft")));
  }
  const pub = await publishQuestion(q.id);
  if (!pub.ok) return pub;
  await db.update(hostSubmissions).set({ status: "approved", reviewerId: adminId, reviewedAt: now })
    .where(eq(hostSubmissions.id, submissionId));
  return { ok: true };
}

/**
 * 반려: 질문은 draft 로 **남겨 둔다** (삭제하지 않음). 사유·심사 이력을 보존해 분쟁·재제출 근거로 쓰기 위함이며
 * draft 는 공개 경로에서 모두 제외된다. host_submissions.questionId 가 유니크라 같은 질문 재심사는 없다.
 */
export async function rejectSubmission(adminId: string, submissionId: string, note: string, now = new Date()): Promise<AdminResult> {
  const err = validateNote(note, "반려 사유");
  if (err) return fail(err);
  const upd = await db.update(hostSubmissions)
    .set({ status: "rejected", reviewerId: adminId, reviewNote: note.trim(), reviewedAt: now })
    .where(and(eq(hostSubmissions.id, submissionId), eq(hostSubmissions.status, "submitted")))
    .returning({ id: hostSubmissions.id });
  return upd.length ? { ok: true } : fail("심사 대기 상태의 제출을 찾을 수 없습니다");
}

// ───────────── 출제권 ─────────────
export type HostRightsRow = {
  userId: string; displayName: string; email: string; status: string; source: string;
  grantedAt: Date; suspendedAt: Date | null; suspendedReason: string | null; banned: boolean;
  resolved: number; meanBrier: number | null;
};

export async function listHostRights(): Promise<HostRightsRow[]> {
  const rows = await db.select({ r: hostRights, name: users.displayName, email: users.email, banned: users.banned })
    .from(hostRights).innerJoin(users, eq(users.id, hostRights.userId)).orderBy(desc(hostRights.grantedAt)).limit(300);
  const stats = await hostStats(rows.map((r) => r.r.userId));
  return rows.map(({ r, name, email, banned }) => ({
    userId: r.userId, displayName: name, email, status: r.status, source: r.source, grantedAt: r.grantedAt,
    suspendedAt: r.suspendedAt, suspendedReason: r.suspendedReason, banned,
    resolved: stats.get(r.userId)?.resolved ?? 0, meanBrier: stats.get(r.userId)?.meanBrier ?? null,
  }));
}

/** 이메일 또는 닉네임(정확히 일치)으로 사용자 찾기 */
export async function findUserByEmailOrName(q: string): Promise<{ id: string; displayName: string } | null> {
  const t = q.trim();
  if (!t) return null;
  const [u] = await db.select({ id: users.id, displayName: users.displayName }).from(users)
    .where(sql`lower(${users.email}) = lower(${t}) or ${users.displayName} = ${t}`).limit(1);
  return u ?? null;
}

/** 운영자 부여(source='admin'). 자격 수치는 면제하되 차단·보호자 제한·만 19세 미만은 거부. 정지 상태면 재개 */
export async function grantHostRights(adminId: string, userId: string, now = new Date()): Promise<AdminResult> {
  void adminId;
  const [u] = await db.select({ birthYear: users.birthYear, banned: users.banned, guardianStatus: users.guardianStatus })
    .from(users).where(eq(users.id, userId)).limit(1);
  if (!u) return fail("사용자를 찾을 수 없습니다");
  const g = checkGrantable(u, now);
  if (!g.ok) return fail(g.reason);
  await db.insert(hostRights).values({ userId, status: "active", source: "admin", grantedAt: now })
    .onConflictDoUpdate({
      target: hostRights.userId,
      set: { status: "active", source: "admin", grantedAt: now, suspendedAt: null, suspendedReason: null },
    });
  return { ok: true };
}

export async function suspendHostRights(adminId: string, userId: string, reason: string, now = new Date()): Promise<AdminResult> {
  void adminId;
  const err = validateNote(reason, "정지 사유");
  if (err) return fail(err);
  const upd = await db.update(hostRights)
    .set({ status: "suspended", suspendedAt: now, suspendedReason: reason.trim() })
    .where(and(eq(hostRights.userId, userId), eq(hostRights.status, "active"))).returning({ id: hostRights.userId });
  return upd.length ? { ok: true } : fail("활성 상태의 출제권이 없습니다");
}

/** 정지 해제. 차단·보호자 제한 계정은 불가 */
export async function reinstateHostRights(adminId: string, userId: string): Promise<AdminResult> {
  void adminId;
  const [u] = await db.select({ banned: users.banned, guardianStatus: users.guardianStatus }).from(users).where(eq(users.id, userId)).limit(1);
  if (!u) return fail("사용자를 찾을 수 없습니다");
  if (u.banned) return fail("차단된 계정입니다");
  if (isGuardianRestricted(u.guardianStatus)) return fail("보호자 동의가 필요한 계정입니다");
  const upd = await db.update(hostRights)
    .set({ status: "active", suspendedAt: null, suspendedReason: null })
    .where(and(eq(hostRights.userId, userId), eq(hostRights.status, "suspended"))).returning({ id: hostRights.userId });
  return upd.length ? { ok: true } : fail("정지 상태의 출제권이 없습니다");
}

// ───────────── 신고 ─────────────
export type ReportStatusFilter = "open" | "actioned" | "dismissed";
export type ReportGroup = {
  questionId: string; slug: string; title: string; status: string; origin: string;
  hostName: string | null; hiddenAt: Date | null; hiddenReason: string | null;
  total: number; reporters: number; reasons: { reason: string; label: string; count: number }[];
  details: { reason: string; detail: string; createdAt: Date }[];
  latestAt: Date;
};

export async function listReports(status: ReportStatusFilter = "open"): Promise<ReportGroup[]> {
  const rows = await db.select({ r: questionReports, q: questions, hostName: users.displayName })
    .from(questionReports)
    .innerJoin(questions, eq(questions.id, questionReports.questionId))
    .leftJoin(users, eq(users.id, questions.createdBy))
    .where(eq(questionReports.status, status)).orderBy(desc(questionReports.createdAt)).limit(1000);
  const groups = new Map<string, { q: typeof rows[number]["q"]; hostName: string | null; rs: typeof rows[number]["r"][] }>();
  for (const { r, q, hostName } of rows) {
    const g = groups.get(q.id) ?? { q, hostName: q.origin === "user" ? hostName : null, rs: [] };
    g.rs.push(r); groups.set(q.id, g);
  }
  return [...groups.values()].map(({ q, hostName, rs }) => ({
    questionId: q.id, slug: q.slug, title: q.title, status: q.status, origin: q.origin, hostName,
    hiddenAt: q.hiddenAt, hiddenReason: q.hiddenReason,
    total: rs.length, reporters: new Set(rs.map((r) => r.reporterId)).size,
    reasons: countReasons(rs.map((r) => r.reason)),
    details: rs.filter((r) => r.detail.trim()).slice(0, 10).map((r) => ({ reason: r.reason, detail: r.detail, createdAt: r.createdAt })),
    latestAt: rs[0].createdAt,
  })).sort((a, b) => b.total - a.total || b.latestAt.getTime() - a.latestAt.getTime());
}

/** 임시 비공개 중인 질문 (복구 대상) */
export async function listHiddenQuestions() {
  return db.select({
    id: questions.id, slug: questions.slug, title: questions.title, status: questions.status,
    hiddenAt: questions.hiddenAt, hiddenReason: questions.hiddenReason,
    openReports: sql<number>`(select count(*)::int from ${questionReports} where ${questionReports.questionId} = ${questions.id} and ${questionReports.status} = 'open')`,
  }).from(questions).where(sql`${questions.hiddenAt} is not null`).orderBy(desc(questions.hiddenAt)).limit(200);
}

/**
 * 신고 처리 (질문 단위, open 신고 전체에 적용).
 *  dismiss: 신고 기각(질문 공개 상태는 그대로 — 자동 비공개였다면 restoreQuestion 으로 따로 복구)
 *  hide: 임시 비공개(hiddenAt=now, hiddenReason) + 신고 actioned
 *  annul: 기존 annulQuestion 으로 무효 처리 + 신고 actioned
 */
export async function handleReport(
  adminId: string, questionId: string, action: ReportAction, note: string, now = new Date(),
): Promise<AdminResult> {
  const [q] = await db.select({ id: questions.id }).from(questions).where(eq(questions.id, questionId)).limit(1);
  if (!q) return fail("질문을 찾을 수 없습니다");
  if (action !== "dismiss") {
    const err = validateNote(note, "조치 사유");
    if (err) return fail(err);
  }
  if (action === "hide") {
    await db.update(questions).set({ hiddenAt: now, hiddenReason: note.trim() }).where(eq(questions.id, questionId));
  } else if (action === "annul") {
    const r = await annulQuestion(questionId, note.trim());
    if (!r.ok) return r;
  }
  await db.update(questionReports)
    .set({ status: action === "dismiss" ? "dismissed" : "actioned", handledBy: adminId, handledAt: now })
    .where(and(eq(questionReports.questionId, questionId), eq(questionReports.status, "open")));
  return { ok: true };
}

/** 임시 비공개 복구: hiddenAt=null, 해당 질문의 열린 신고는 기각 처리 */
export async function restoreQuestion(adminId: string, questionId: string, now = new Date()): Promise<AdminResult> {
  const upd = await db.update(questions).set({ hiddenAt: null, hiddenReason: null })
    .where(and(eq(questions.id, questionId), sql`${questions.hiddenAt} is not null`)).returning({ id: questions.id });
  if (!upd.length) return fail("비공개 상태의 질문이 아닙니다");
  await db.update(questionReports).set({ status: "dismissed", handledBy: adminId, handledAt: now })
    .where(and(eq(questionReports.questionId, questionId), eq(questionReports.status, "open")));
  return { ok: true };
}

// ───────────── 발송 대기 메일 ─────────────
export type OutboxStatus = "queued" | "sent" | "failed";
export async function listOutbox(status: OutboxStatus = "queued") {
  return db.select().from(emailOutbox).where(eq(emailOutbox.status, status))
    .orderBy(status === "queued" ? emailOutbox.createdAt : desc(emailOutbox.createdAt)).limit(200);
}

export async function markOutboxSent(id: string, now = new Date()): Promise<AdminResult> {
  const upd = await db.update(emailOutbox).set({ status: "sent", sentAt: now, error: null })
    .where(and(eq(emailOutbox.id, id), eq(emailOutbox.status, "queued"))).returning({ id: emailOutbox.id });
  return upd.length ? { ok: true } : fail("대기 중인 메일이 아닙니다");
}
