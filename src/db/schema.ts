/**
 * DB 스키마 — 팀장 소유. 팀원은 직접 수정하지 말고 필요한 변경은 보고서에 적을 것.
 * 설계 원칙(실행계획 법률 검토):
 *  - 참가비·포인트 판매·현금화·양도 없음 → 포인트/지갑 테이블 자체가 없다.
 *  - 국내 공직선거 질문 금지 → category 에 국내 선거가 없다.
 */
import {
  pgTable, uuid, text, integer, boolean, timestamp, real, jsonb,
  primaryKey, index, uniqueIndex, pgEnum,
} from "drizzle-orm/pg-core";

export const roleEnum = pgEnum("role", ["user", "admin"]);

export const categoryEnum = pgEnum("category", [
  "us_china",        // 미·중 관계
  "russia_ukraine",  // 러시아·우크라이나
  "middle_east",     // 중동
  "us_politics",     // 미국 정치·선거
  "north_korea",     // 북한
  "japan_europe",    // 일본·유럽 정치
  "rates_tariffs",   // 주요국 금리·관세 결정
]);

export const questionStatusEnum = pgEnum("question_status", [
  "draft", "open", "closed", "resolved", "annulled",
]);

export const disputeStatusEnum = pgEnum("dispute_status", ["open", "accepted", "rejected"]);
export const flagStatusEnum = pgEnum("flag_status", ["open", "dismissed", "confirmed"]);
export const awardStatusEnum = pgEnum("award_status", ["pending", "verified", "paid", "void"]);

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  displayName: text("display_name").notNull().unique(),
  role: roleEnum("role").notNull().default("user"),
  signupIp: text("signup_ip"),
  /** 경품 수령 시에만 본인인증. 인증 완료 시각 */
  identityVerifiedAt: timestamp("identity_verified_at", { withTimezone: true }),
  /** 본인인증 CI 해시 — 1인 1계정 판별용. 원문 저장 금지 */
  identityHash: text("identity_hash").unique(),
  banned: boolean("banned").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const sessions = pgTable("sessions", {
  /** sha256(token) hex. 원본 토큰은 쿠키에만 */
  id: text("id").primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  ip: text("ip"),
  userAgent: text("user_agent"),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("sessions_user_idx").on(t.userId)]);

export const questions = pgTable("questions", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  category: categoryEnum("category").notNull(),
  /** 판정 기준 — 무엇이 YES인지 */
  resolutionCriteria: text("resolution_criteria").notNull(),
  /** 판정 출처 — 예: 공식 발표, 로이터·연합뉴스 보도 */
  resolutionSource: text("resolution_source").notNull(),
  status: questionStatusEnum("status").notNull().default("draft"),
  openAt: timestamp("open_at", { withTimezone: true }).notNull(),
  /** 예측 마감 */
  closeAt: timestamp("close_at", { withTimezone: true }).notNull(),
  /** 판정 예정일 */
  resolveBy: timestamp("resolve_by", { withTimezone: true }).notNull(),
  /** true=YES, false=NO, null=미판정 */
  outcome: boolean("outcome"),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  resolutionNote: text("resolution_note"),
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("questions_status_idx").on(t.status), index("questions_category_idx").on(t.category)]);

/** 예측 이력 — append-only. 사용자의 '현재 예측'은 가장 최근 행 */
export const forecasts = pgTable("forecasts", {
  id: uuid("id").primaryKey().defaultRandom(),
  questionId: uuid("question_id").notNull().references(() => questions.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  /** 1~99 정수 % */
  probability: integer("probability").notNull(),
  /** 근거 한 줄 (≤280자) */
  rationale: text("rationale"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("forecasts_q_user_time_idx").on(t.questionId, t.userId, t.createdAt),
  index("forecasts_q_time_idx").on(t.questionId, t.createdAt),
]);

/** 판정 시 계산되는 사용자별 질문 점수 (scoring 모듈이 기록) */
export const questionScores = pgTable("question_scores", {
  questionId: uuid("question_id").notNull().references(() => questions.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  /** 시간가중 브라이어 점수 0~1, 낮을수록 좋음 */
  brier: real("brier").notNull(),
  forecastCount: integer("forecast_count").notNull(),
  scoredAt: timestamp("scored_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.questionId, t.userId] }), index("qs_user_idx").on(t.userId)]);

/** 집계 확률 스냅샷 (시계열 그래프·위젯·B2B 피드용) */
export const aggregateSnapshots = pgTable("aggregate_snapshots", {
  id: uuid("id").primaryKey().defaultRandom(),
  questionId: uuid("question_id").notNull().references(() => questions.id, { onDelete: "cascade" }),
  /** 단순 평균 (0~1) */
  mean: real("mean").notNull(),
  /** 정예 예측 — 과거 정확도 가중 (0~1). 자격자 없으면 null */
  elite: real("elite"),
  forecasterCount: integer("forecaster_count").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("agg_q_time_idx").on(t.questionId, t.createdAt)]);

/** 판정 이의제기 — 판정 후 48시간 */
export const disputes = pgTable("disputes", {
  id: uuid("id").primaryKey().defaultRandom(),
  questionId: uuid("question_id").notNull().references(() => questions.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  body: text("body").notNull(),
  status: disputeStatusEnum("status").notNull().default("open"),
  adminNote: text("admin_note"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  handledAt: timestamp("handled_at", { withTimezone: true }),
}, (t) => [uniqueIndex("disputes_one_per_user").on(t.questionId, t.userId)]);

/** 분기 시즌 */
export const seasons = pgTable("seasons", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull().unique(),
  startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
  endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
  /** 회사·스폰서 예산 — 참가자 돈 아님 */
  prizeBudgetKrw: integer("prize_budget_krw").notNull().default(0),
  sponsor: text("sponsor"),
});

/** 시즌 경품 — 정확도 상위자 지급. 추첨 없음 */
export const prizeAwards = pgTable("prize_awards", {
  id: uuid("id").primaryKey().defaultRandom(),
  seasonId: uuid("season_id").notNull().references(() => seasons.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id),
  rank: integer("rank").notNull(),
  amountKrw: integer("amount_krw").notNull(),
  /** 기타소득 원천징수 합계(소득세+지방소득세, 원). 기타소득금액이 건별 5만원 초과면 전액 과세 — 계산은 lib/admin/awards-logic.ts */
  withholdingKrw: integer("withholding_krw").notNull().default(0),
  status: awardStatusEnum("status").notNull().default("pending"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("awards_season_user").on(t.seasonId, t.userId)]);

/** 어뷰징(다계정 등) 탐지 결과 */
export const abuseFlags = pgTable("abuse_flags", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  reason: text("reason").notNull(),
  details: jsonb("details").$type<Record<string, unknown>>().notNull().default({}),
  status: flagStatusEnum("status").notNull().default("open"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** B2B API 키 (2단계 유료 API 대비, MVP는 무료 파일럿용) */
export const apiKeys = pgTable("api_keys", {
  id: uuid("id").primaryKey().defaultRandom(),
  orgName: text("org_name").notNull(),
  /** sha256(원본 키) hex. 원본은 발급 시 한 번만 보여줌 */
  keyHash: text("key_hash").notNull().unique(),
  /** 화면 표시용 앞 8자 (예: fk_live_ab12cd34) */
  keyPrefix: text("key_prefix").notNull().default(""),
  /** pilot(무료 파일럿) | paid */
  plan: text("plan").notNull().default("pilot"),
  /** 분당 요청 한도 */
  rateLimitPerMin: integer("rate_limit_per_min").notNull().default(60),
  note: text("note"),
  lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
});

/** B2B API 호출 기록 — 사용량 제한·과금 근거 */
export const apiUsage = pgTable("api_usage", {
  id: uuid("id").primaryKey().defaultRandom(),
  apiKeyId: uuid("api_key_id").notNull().references(() => apiKeys.id, { onDelete: "cascade" }),
  path: text("path").notNull(),
  status: integer("status").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("api_usage_key_time_idx").on(t.apiKeyId, t.createdAt)]);

/** 외부 비교 확률 — 같은 질문에 대한 해외 예측시장·언론 전망 (정확도 비교표·영업자료용) */
export const benchmarks = pgTable("benchmarks", {
  id: uuid("id").primaryKey().defaultRandom(),
  questionId: uuid("question_id").notNull().references(() => questions.id, { onDelete: "cascade" }),
  /** 예: Polymarket, Kalshi, Metaculus, 연합뉴스 전망 */
  source: text("source").notNull(),
  /** 0~1 */
  probability: real("probability").notNull(),
  /** 관측 시각 — 정확도 비교는 마감 직전 값 사용 */
  observedAt: timestamp("observed_at", { withTimezone: true }).notNull(),
  url: text("url"),
  note: text("note"),
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("benchmarks_q_idx").on(t.questionId, t.observedAt)]);

/** 로그인 시도 기록 — 무차별 대입 차단 (팀장 소유) */
export const loginAttempts = pgTable("login_attempts", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull(),
  ip: text("ip"),
  success: boolean("success").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("login_attempts_email_time_idx").on(t.email, t.createdAt), index("login_attempts_ip_time_idx").on(t.ip, t.createdAt)]);

/** 정기 작업 실행 기록 */
export const jobRuns = pgTable("job_runs", {
  id: uuid("id").primaryKey().defaultRandom(),
  job: text("job").notNull(),
  ok: boolean("ok").notNull(),
  details: jsonb("details").$type<Record<string, unknown>>().notNull().default({}),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
}, (t) => [index("job_runs_job_time_idx").on(t.job, t.startedAt)]);

export type User = typeof users.$inferSelect;
export type ApiKey = typeof apiKeys.$inferSelect;
export type Benchmark = typeof benchmarks.$inferSelect;
export type Question = typeof questions.$inferSelect;
export type Forecast = typeof forecasts.$inferSelect;
export type Category = (typeof categoryEnum.enumValues)[number];
export type QuestionStatus = (typeof questionStatusEnum.enumValues)[number];

export const CATEGORY_LABELS: Record<Category, string> = {
  us_china: "미·중 관계",
  russia_ukraine: "러시아·우크라이나",
  middle_east: "중동",
  us_politics: "미국 정치·선거",
  north_korea: "북한",
  japan_europe: "일본·유럽 정치",
  rates_tariffs: "금리·관세",
};
