/**
 * 시드 — `npm run db:seed` (tsx --env-file=.env.local scripts/seed.ts)
 * 멱등: 실행할 때마다 @seed.local 사용자, slug 가 seed- 로 시작하는 질문, 시드 시즌을 지우고 다시 만든다.
 * 모든 날짜는 실행 시각(now) 기준 상대값. 질문·결과는 데모용 가상 데이터다.
 *
 * 집계 스냅샷(aggregate_snapshots)은 시간 흐름에 맞게 직접 insert 한다. 정예 값은 사용자의 잠재 실력으로
 * 근사한 데모용 값이며, 마지막에 팀원1 함수(recordAggregateSnapshot / scoreResolvedQuestion)로 실제 값을 덧붙인다.
 */
import { createHash } from "node:crypto";
import { like } from "drizzle-orm";
import { db } from "../src/db";
import {
  aggregateSnapshots, emailOutbox, forecasts, guardianConsents, questions, seasons, users,
  type Category,
} from "../src/db/schema";
import { hashPassword } from "../src/lib/auth/password";
import { checkQuestionCompliance } from "../src/lib/compliance";
import { recordAggregateSnapshot, scoreResolvedQuestion } from "../src/lib/scoring";

const DAY = 86_400_000;
const NOW = Date.now();
const at = (ms: number) => new Date(ms);

// 결정적 난수 (mulberry32)
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = rng(20261209);
const between = (a: number, b: number) => a + (b - a) * rand();
const randn = () => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
const logit = (p: number) => Math.log(p / (1 - p));
const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));
const clampP = (p: number) => Math.min(99, Math.max(1, Math.round(p * 100)));

type Kind = "R" | "O" | "C";
type Seed = { cat: Category; kind: Kind; outcome?: boolean; title: string };
const Y = true, N = false;

const SOURCES: Record<Category, string> = {
  us_china: "미국 백악관·상무부·재무부, 중국 외교부·상무부 공식 발표 및 로이터·AP·연합뉴스 보도",
  russia_ukraine: "러시아·우크라이나 정부, EU 집행위원회, IAEA 공식 발표 및 로이터·AP·연합뉴스 보도",
  middle_east: "관련국 정부, 유엔, IAEA, OPEC 공식 발표 및 로이터·AP·연합뉴스 보도",
  us_politics: "미국 연방의회·연방대법원·연방선거관리 공식 기록 및 로이터·AP 보도",
  north_korea: "한국 합참·통일부 발표, 조선중앙통신 및 로이터·연합뉴스 보도",
  japan_europe: "각국 정부·중앙은행·EU 공식 발표 및 로이터·AP·연합뉴스 보도",
  rates_tariffs: "각국 중앙은행 통화정책 결정문, 정부 관보·관세 고시 및 로이터·블룸버그 보도",
};

const SEEDS: Seed[] = [
  // 미·중 관계
  { cat: "us_china", kind: "R", outcome: Y, title: "미·중 정상이 2026년 3분기 안에 공식 정상회담을 가질까?" },
  { cat: "us_china", kind: "R", outcome: N, title: "미국이 2026년 상반기 안에 중국산 반도체에 대한 수출 통제를 새로 발표할까?" },
  { cat: "us_china", kind: "R", outcome: Y, title: "중국 정부가 2026년 상반기 중 미국산 대두 구매 확대를 공식 발표할까?" },
  { cat: "us_china", kind: "R", outcome: N, title: "미국 재무부가 2026년 상반기 환율보고서에서 중국을 환율조작국으로 지정할까?" },
  { cat: "us_china", kind: "O", title: "미·중이 2027년 1분기 안에 관세 휴전 연장에 합의할까?" },
  { cat: "us_china", kind: "O", title: "중국이 2027년 3월 말까지 미국산 항공기 구매 계약을 공식 발표할까?" },
  { cat: "us_china", kind: "C", title: "미국이 2026년 12월 말까지 중국 기업을 수출통제 명단에 추가할까?" },
  // 러시아·우크라이나
  { cat: "russia_ukraine", kind: "R", outcome: N, title: "러시아와 우크라이나가 2026년 상반기 안에 전면 휴전 협정에 서명할까?" },
  { cat: "russia_ukraine", kind: "R", outcome: Y, title: "EU가 2026년 상반기 중 러시아에 대한 새 제재 패키지를 채택할까?" },
  { cat: "russia_ukraine", kind: "R", outcome: N, title: "러시아·우크라이나 정상이 2026년 3분기 안에 직접 회담을 가질까?" },
  { cat: "russia_ukraine", kind: "R", outcome: Y, title: "러시아와 우크라이나가 2026년 3분기 안에 포로 교환을 실시할까?" },
  { cat: "russia_ukraine", kind: "O", title: "2027년 1분기 안에 러시아·우크라이나 휴전이 발효될까?" },
  { cat: "russia_ukraine", kind: "O", title: "EU가 2027년 3월 말까지 동결 러시아 자산 활용 방안을 최종 승인할까?" },
  { cat: "russia_ukraine", kind: "C", title: "IAEA 점검단이 2026년 12월 안에 자포리자 원전 현장을 방문할까?" },
  // 중동
  { cat: "middle_east", kind: "R", outcome: N, title: "가자지구에 국제안정화군이 2026년 상반기 안에 첫 병력을 배치할까?" },
  { cat: "middle_east", kind: "R", outcome: Y, title: "이란이 2026년 상반기 중 IAEA 사찰단의 핵시설 접근을 일부 허용할까?" },
  { cat: "middle_east", kind: "R", outcome: N, title: "사우디아라비아와 이스라엘이 2026년 3분기 안에 외교 관계 정상화에 합의할까?" },
  { cat: "middle_east", kind: "R", outcome: Y, title: "OPEC+가 2026년 3분기 회의에서 산유량 증산을 결정할까?" },
  { cat: "middle_east", kind: "O", title: "2027년 1분기 중 브렌트유가 배럴당 90달러를 넘을까?" },
  { cat: "middle_east", kind: "O", title: "이란과 서방의 핵 협상이 2027년 3월 말까지 재개될까?" },
  { cat: "middle_east", kind: "C", title: "후티 반군이 2026년 12월 안에 홍해 상선 공격 중단을 선언할까?" },
  // 미국 정치·선거
  { cat: "us_politics", kind: "R", outcome: Y, title: "미국 2026년 중간선거 투표율이 2022년 중간선거보다 높을까?" },
  { cat: "us_politics", kind: "R", outcome: N, title: "미국 연방정부가 2026년 상반기 안에 셧다운에 들어갈까?" },
  { cat: "us_politics", kind: "R", outcome: Y, title: "미국 연방대법원이 2026년 6월 말까지 관세 권한 관련 판결을 내릴까?" },
  { cat: "us_politics", kind: "R", outcome: N, title: "미국 상원이 2026년 상반기 안에 포괄적 이민 개혁법을 통과시킬까?" },
  { cat: "us_politics", kind: "O", title: "미국 의회가 2027 회계연도 예산안을 2027년 3월 말까지 통과시킬까?" },
  { cat: "us_politics", kind: "O", title: "미국 연방정부가 2027년 1분기 안에 부분 셧다운에 들어갈까?" },
  { cat: "us_politics", kind: "C", title: "미국 상원이 2026년 12월 안에 국방수권법(NDAA)을 통과시킬까?" },
  // 북한
  { cat: "north_korea", kind: "R", outcome: Y, title: "북한이 2026년 상반기 중 탄도미사일을 발사할까?" },
  { cat: "north_korea", kind: "R", outcome: N, title: "북한이 2026년 3분기 안에 7차 핵실험을 실시할까?" },
  { cat: "north_korea", kind: "R", outcome: N, title: "미국과 북한이 2026년 3분기 안에 정상회담을 개최할까?" },
  { cat: "north_korea", kind: "R", outcome: Y, title: "북한이 2026년 상반기 안에 위성 발사를 시도할까?" },
  { cat: "north_korea", kind: "O", title: "북한이 2027년 1분기 안에 ICBM급 미사일을 발사할까?" },
  { cat: "north_korea", kind: "O", title: "북한이 2027년 3월 말까지 한국 정부의 대화 제의에 공식 응답할까?" },
  { cat: "north_korea", kind: "C", title: "북한이 2026년 12월 안에 노동당 전원회의 결과를 발표할까?" },
  // 일본·유럽 정치
  { cat: "japan_europe", kind: "R", outcome: Y, title: "일본은행(BOJ)이 2026년 상반기 중 정책금리를 인상할까?" },
  { cat: "japan_europe", kind: "R", outcome: N, title: "프랑스 정부가 2026년 상반기 안에 불신임으로 붕괴할까?" },
  { cat: "japan_europe", kind: "R", outcome: Y, title: "독일 연방의회가 2026년 상반기 중 국방비 증액 예산을 통과시킬까?" },
  { cat: "japan_europe", kind: "R", outcome: N, title: "일본 총리가 2026년 상반기 안에 교체될까?" },
  { cat: "japan_europe", kind: "R", outcome: Y, title: "EU가 2026년 상반기 중 방위 공동조달 기금을 공식 출범시킬까?" },
  { cat: "japan_europe", kind: "O", title: "일본은행(BOJ)이 2027년 1분기 중 정책금리를 추가 인상할까?" },
  { cat: "japan_europe", kind: "O", title: "프랑스 의회가 2027년 예산안을 2027년 2월 말까지 확정할까?" },
  { cat: "japan_europe", kind: "O", title: "독일 연립정부가 2027년 3월 말까지 유지될까?" },
  // 금리·관세
  { cat: "rates_tariffs", kind: "R", outcome: Y, title: "미국 연준이 2026년 3분기 안에 기준금리를 인하할까?" },
  { cat: "rates_tariffs", kind: "R", outcome: N, title: "유럽중앙은행(ECB)이 2026년 상반기 중 기준금리를 인상할까?" },
  { cat: "rates_tariffs", kind: "R", outcome: Y, title: "미국이 2026년 상반기 안에 새로운 품목별 관세를 발효할까?" },
  { cat: "rates_tariffs", kind: "R", outcome: N, title: "캐나다 중앙은행이 2026년 상반기 중 기준금리를 인하할까?" },
  { cat: "rates_tariffs", kind: "R", outcome: Y, title: "중국 인민은행이 2026년 상반기 중 지급준비율을 인하할까?" },
  { cat: "rates_tariffs", kind: "O", title: "미국 연준이 2027년 1분기 FOMC 회의에서 기준금리를 인하할까?" },
  { cat: "rates_tariffs", kind: "O", title: "미국이 2027년 3월 말까지 EU산 자동차 관세율을 변경할까?" },
];

const NAMES = ["북극성", "여우비", "은하수", "달무리", "바람결", "새벽안개", "소나기", "별똥별", "파랑새", "한라봉",
  "청설모", "무지개", "산들바람", "물안개", "노을빛", "솔바람", "눈꽃", "하늘다람쥐", "가랑비", "샛별",
  "해오라기", "구름결", "초록잎", "은빛여울", "새벽별", "나비잠", "돌담길", "꽃구름", "아침이슬", "푸른솔"];

const fmtDate = (ms: number) => new Date(ms + 9 * 3600_000).toISOString().slice(0, 10);

async function chunked<T>(rows: T[], size: number, fn: (c: T[]) => Promise<unknown>) {
  for (let i = 0; i < rows.length; i += size) await fn(rows.slice(i, i + size));
}

// 시드 계정의 비밀번호·동의 토큰은 공개 저장소에 적혀 있으므로 로컬 DB 에서만 실행한다.
function assertLocalDatabase() {
  let host = "";
  try { host = new URL(process.env.DATABASE_URL ?? "").hostname; } catch { /* 아래에서 거부 */ }
  if (!["localhost", "127.0.0.1", "[::1]"].includes(host)) {
    throw new Error("시드는 로컬 DB(localhost) 전용입니다. 운영·원격 DB 에는 실행할 수 없습니다.");
  }
}

async function cleanup() {
  assertLocalDatabase();
  await db.delete(emailOutbox).where(like(emailOutbox.toEmail, "%@seed.local"));
  await db.delete(seasons).where(like(seasons.name, "%(시드)"));
  await db.delete(questions).where(like(questions.slug, "seed-%"));
  await db.delete(users).where(like(users.email, "%@seed.local"));
}

function quarterBoundsKst(now: number): { name: string; start: number; end: number } {
  const k = new Date(now + 9 * 3600_000);
  const y = k.getUTCFullYear();
  const q = Math.floor(k.getUTCMonth() / 3);
  const start = Date.UTC(y, q * 3, 1) - 9 * 3600_000;
  const end = Date.UTC(y, q * 3 + 3, 1) - 9 * 3600_000 - 1000;
  return { name: `${y} Q${q + 1} (시드)`, start, end };
}

async function main() {
  // 0) 준법 검사 — 시드 질문이 통과하지 못하면 중단
  const built = SEEDS.map((s, i) => {
    const n = String(i + 1).padStart(2, "0");
    let openAt: number, closeAt: number;
    if (s.kind === "R") {
      closeAt = NOW - between(6, 150) * DAY;
      openAt = closeAt - between(25, 70) * DAY;
    } else if (s.kind === "C") {
      closeAt = NOW - between(1, 9) * DAY;
      openAt = closeAt - between(30, 60) * DAY;
    } else {
      openAt = NOW - between(5, 40) * DAY;
      closeAt = NOW + between(10, 120) * DAY;
    }
    const description = "국제정세 이슈에 대한 예측 질문입니다. (데모 시드 데이터)";
    const resolutionCriteria = `${fmtDate(closeAt)} 이전에 질문에 적힌 사건이 공식 발표 또는 복수의 주요 통신사 보도로 확인되면 YES, 확인되지 않으면 NO 로 판정한다.`;
    const check = checkQuestionCompliance({ title: s.title, description, resolutionCriteria });
    if (!check.ok) throw new Error(`시드 질문이 준법 검사 실패: "${s.title}" → ${JSON.stringify(check.issues)}`);
    const pTrue = s.kind === "R" ? (s.outcome ? between(0.55, 0.92) : between(0.08, 0.45)) : between(0.15, 0.85);
    const status = s.kind === "R" ? "resolved" : s.kind === "C" ? "closed" : "open";
    return { s, n, openAt, closeAt, description, resolutionCriteria, pTrue, status } as const;
  });

  await cleanup();

  // 1) 사용자
  const demoHash = await hashPassword("demo1234");
  const adminHash = await hashPassword("admin1234");
  const [admin] = await db.insert(users).values({
    email: "admin@seed.local", passwordHash: adminHash, displayName: "시드관리자", role: "admin", birthYear: 1980,
    createdAt: at(NOW - 300 * DAY),
  }).returning();
  const order = Array.from({ length: 30 }, (_, i) => i).sort(() => rand() - 0.5);
  const demoValues = NAMES.map((name, i) => ({
    email: `user${String(i + 1).padStart(2, "0")}@seed.local`,
    passwordHash: demoHash,
    displayName: name,
    role: "user" as const,
    birthYear: 1985 + (i * 7) % 16, // 1985–2000 (자가신고 출생연도, 모두 만 19세 이상)
    createdAt: at(NOW - between(240, 280) * DAY),
  }));
  const demo = await db.insert(users).values(demoValues).returning();
  const people: { id: string; skill: number; bias: number; activity: number; sharp?: boolean }[] = demo.map((u, i) => ({
    id: u.id,
    skill: 0.1 + 0.85 * (order[i] / 29),
    bias: randn() * 0.3,
    activity: between(0.45, 0.9),
  }));

  // 이용자 출제 자격 사용자 2명: 만 19세+, 가입 30일+, 확정 질문 30건 전부 예측(sharp=결과에 가깝게 예측 → 평균 Brier 0.20 미만), 정상 계정
  const hostUsers = await db.insert(users).values([1, 2].map((n) => ({
    email: `host${n}@seed.local`, passwordHash: demoHash, displayName: `시드출제자${n}`, role: "user" as const,
    birthYear: n === 1 ? 1988 : 1993, createdAt: at(NOW - (200 + n * 10) * DAY),
  }))).returning();
  for (const u of hostUsers) people.push({ id: u.id, skill: 1, bias: 0, activity: 1, sharp: true });

  // 만 14세 미만 보호자 동의 대기 사용자 1명 (동의 링크는 데모용 고정 토큰, 실제 서비스 토큰은 무작위)
  const kstYear = new Date(NOW + 9 * 3600_000).getUTCFullYear();
  const [minor] = await db.insert(users).values({
    email: "minor@seed.local", passwordHash: demoHash, displayName: "시드어린이", role: "user",
    birthYear: kstYear - 10, guardianStatus: "pending", createdAt: at(NOW - 3 * DAY),
  }).returning();
  const demoToken = "seed-guardian-demo-token-0123456789abcdef";
  await db.insert(guardianConsents).values({
    userId: minor.id, guardianEmail: "guardian-minor@seed.local", tokenHash: createHash("sha256").update(demoToken).digest("hex"),
    status: "pending", method: "email_token", consentVersion: "2026-12-v1", requestedAt: at(NOW - 3 * DAY), expiresAt: at(NOW + 4 * DAY),
  });
  await db.insert(emailOutbox).values({
    toEmail: "guardian-minor@seed.local", kind: "guardian_consent", status: "queued",
    subject: "[Forecast] 만 14세 미만 자녀의 가입에 대한 보호자 동의 요청 (시드)",
    body: `데모 동의 링크: /guardian/consent/${demoToken}`,
  });

  // 2) 시즌 (현재 포함)
  const qb = quarterBoundsKst(NOW);
  await db.insert(seasons).values({
    name: qb.name, startsAt: at(qb.start), endsAt: at(qb.end), prizeBudgetKrw: 3_000_000, sponsor: "시드 후원사",
  });

  // 3) 질문
  const insertedQ = await db.insert(questions).values(built.map((b) => ({
    slug: `seed-q${b.n}`,
    title: b.s.title,
    description: b.description,
    category: b.s.cat,
    resolutionCriteria: b.resolutionCriteria,
    resolutionSource: SOURCES[b.s.cat],
    status: b.status,
    openAt: at(b.openAt),
    closeAt: at(b.closeAt),
    resolveBy: at(b.closeAt + 7 * DAY),
    outcome: b.s.kind === "R" ? b.s.outcome! : null,
    resolvedAt: b.s.kind === "R" ? at(b.closeAt + between(1, 3) * DAY) : null,
    resolutionNote: b.s.kind === "R" ? `${SOURCES[b.s.cat].split(" 및 ")[0]}의 발표를 기준으로 ${b.s.outcome ? "YES" : "NO"} 로 판정.` : null,
    createdBy: admin.id,
    createdAt: at(b.openAt - 2 * DAY),
  }))).returning({ id: questions.id, slug: questions.slug });
  const idBySlug = new Map(insertedQ.map((q) => [q.slug, q.id]));

  // 4) 예측 이력 + 집계 스냅샷
  type F = { userId: string; p: number; t: number };
  const forecastRows: (typeof forecasts.$inferInsert)[] = [];
  const snapshotRows: (typeof aggregateSnapshots.$inferInsert)[] = [];

  for (const b of built) {
    const qid = idBySlug.get(`seed-q${b.n}`)!;
    const end = Math.min(b.closeAt, NOW) - 3600_000;
    const span = b.closeAt - b.openAt;
    const all: F[] = [];
    for (const u of people) {
      if (rand() > u.activity) continue;
      const k = 1 + Math.floor(rand() * 3.5);
      const times = Array.from({ length: k }, () => between(b.openAt + 3600_000, end)).sort((a, c) => a - c);
      for (const t of times) {
        const frac = Math.min(1, Math.max(0, (t - b.openAt) / span));
        const eff = u.sharp && b.s.kind === "R" ? (b.s.outcome ? 0.85 : 0.15) : 0.5 + (b.pTrue - 0.5) * (0.4 + 0.6 * frac);
        const sd = u.sharp ? 0.3 : 0.2 + (1 - u.skill) * 1.5;
        const p = sigmoid(logit(Math.min(0.97, Math.max(0.03, eff))) + u.bias + randn() * sd);
        all.push({ userId: u.id, p: clampP(p), t });
      }
    }
    for (const f of all) forecastRows.push({ questionId: qid, userId: f.userId, probability: f.p, createdAt: at(f.t) });

    // 스냅샷 체크포인트: 2일 간격 + 마지막(마감 또는 현재)
    const skillById = new Map(people.map((u) => [u.id, u.skill]));
    const cps: number[] = [];
    for (let t = b.openAt + 2 * DAY; t < end; t += 2 * DAY) cps.push(t);
    cps.push(b.s.kind === "O" ? NOW - 60_000 : b.closeAt);
    const sorted = [...all].sort((a, c) => a.t - c.t);
    for (const cp of cps) {
      const latest = new Map<string, number>();
      for (const f of sorted) { if (f.t <= cp) latest.set(f.userId, f.p); else break; }
      if (latest.size === 0) continue;
      let sum = 0, wsum = 0, wp = 0;
      for (const [uid, p] of latest) {
        sum += p / 100;
        const sk = skillById.get(uid)!;
        const w = sk > 0.35 ? Math.max(0, 0.25 - (0.03 + (1 - sk) * 0.25)) : 0;
        wsum += w; wp += w * (p / 100);
      }
      snapshotRows.push({
        questionId: qid, mean: sum / latest.size, elite: wsum > 0 ? wp / wsum : null,
        forecasterCount: latest.size, createdAt: at(cp),
      });
    }
  }
  await chunked(forecastRows, 500, (c) => db.insert(forecasts).values(c));
  await chunked(snapshotRows, 500, (c) => db.insert(aggregateSnapshots).values(c));

  console.log(`시드 데이터 입력 완료: 사용자 ${demo.length + 1 + hostUsers.length + 1}, 질문 ${insertedQ.length}, 예측 ${forecastRows.length}, 스냅샷 ${snapshotRows.length}`);

  // 5) 팀원1 함수로 실제 점수·집계 반영
  try {
    const resolvedIds = built.filter((b) => b.s.kind === "R").map((b) => idBySlug.get(`seed-q${b.n}`)!);
    for (const id of resolvedIds) await scoreResolvedQuestion(id);
    for (const b of built.filter((x) => x.s.kind === "O")) await recordAggregateSnapshot(idBySlug.get(`seed-q${b.n}`)!);
    console.log("점수 계산·집계 스냅샷 완료");
  } catch (e) {
    console.error("점수·집계 단계 실패 (scoring 모듈 미구현이면 통합 후 다시 실행):", e);
    throw e;
  }
}

main()
  .then(() => process.exit(0))
  .catch((e) => { console.error(e); process.exit(1); });
