/** 어뷰징 탐지 휴리스틱 — 순수 함수 (DB 없음) */
export const ABUSE_THRESHOLDS = {
  /** ① 같은 가입 IP, 이 시간 안에 */
  signupWindowMs: 24 * 3600 * 1000,
  /** ① 가입 계정 수 이상 */
  signupMinAccounts: 3,
  /** ② 같은 시각으로 보는 간격 */
  coordWindowMs: 5 * 60 * 1000,
  /** ② 같은 확률로 보는 허용 오차 (%p) */
  coordProbTolerance: 2,
  /** ② 반복 질문 수 이상 */
  coordMinQuestions: 3,
  /** ③ 가입 후 이 시간 안에 */
  burstWindowMs: 3600 * 1000,
  /** ③ 예측한 서로 다른 질문 수 이상 */
  burstMinQuestions: 20,
} as const;

export type AbuseReason = "signup_ip_cluster" | "coordinated_forecasts" | "signup_burst";

export const ABUSE_REASON_LABELS: Record<string, string> = {
  signup_ip_cluster: "같은 IP 에서 24시간 내 3계정 이상 가입",
  coordinated_forecasts: "같은 IP 계정들의 동시각·유사 확률 예측 반복",
  signup_burst: "가입 직후 1시간 내 20개 이상 질문 예측",
};

export type NewFlag = { userId: string; reason: AbuseReason; details: Record<string, unknown> };

/** ① 가입 IP 군집. 같은 IP 로 24시간(슬라이딩 창) 안에 가입한 계정이 3개 이상이면 그 계정 모두 */
export function detectSignupClusters(
  users: { id: string; signupIp: string | null; createdAt: Date }[],
  t = ABUSE_THRESHOLDS,
): NewFlag[] {
  const byIp = new Map<string, { id: string; at: number }[]>();
  for (const u of users) {
    if (!u.signupIp) continue;
    const arr = byIp.get(u.signupIp) ?? [];
    arr.push({ id: u.id, at: u.createdAt.getTime() });
    byIp.set(u.signupIp, arr);
  }
  const out: NewFlag[] = [];
  for (const [ip, list] of byIp) {
    list.sort((a, b) => a.at - b.at);
    const flagged = new Set<string>();
    for (let i = 0; i < list.length; i++) {
      const win = list.filter((x) => x.at >= list[i].at && x.at - list[i].at <= t.signupWindowMs);
      if (win.length >= t.signupMinAccounts) win.forEach((x) => flagged.add(x.id));
    }
    if (flagged.size === 0) continue;
    const ids = [...flagged];
    for (const id of ids) {
      out.push({
        userId: id, reason: "signup_ip_cluster",
        details: { signupIp: ip, accountCount: ids.length, userIds: ids, windowHours: 24 },
      });
    }
  }
  return out;
}

export type ForecastRow = { userId: string; questionId: string; probability: number; createdAt: Date };

/**
 * ② 같은 세션 IP 를 공유하는 계정 쌍이 같은 질문에 5분 내·±2%p 이내 예측을 3질문 이상 반복.
 * ipUsers: IP → 그 IP 로 세션이 있었던 사용자 id 목록
 */
export function detectCoordinatedForecasts(
  ipUsers: Map<string, string[]>,
  forecasts: ForecastRow[],
  t = ABUSE_THRESHOLDS,
): NewFlag[] {
  const byUserQ = new Map<string, ForecastRow[]>();
  for (const f of forecasts) {
    const k = `${f.userId}|${f.questionId}`;
    const a = byUserQ.get(k) ?? [];
    a.push(f);
    byUserQ.set(k, a);
  }
  const questionsOf = new Map<string, Set<string>>();
  for (const f of forecasts) {
    const s = questionsOf.get(f.userId) ?? new Set();
    s.add(f.questionId);
    questionsOf.set(f.userId, s);
  }
  const acc = new Map<string, { ips: Set<string>; partners: Set<string>; questions: Set<string> }>();
  const seenPair = new Set<string>();
  for (const [ip, idsRaw] of ipUsers) {
    const ids = [...new Set(idsRaw)];
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        const [a, b] = [ids[i], ids[j]];
        const pk = `${a}|${b}`;
        const matched: string[] = [];
        const qa = questionsOf.get(a);
        const qb = questionsOf.get(b);
        if (qa && qb) {
          for (const q of qa) {
            if (!qb.has(q)) continue;
            const fa = byUserQ.get(`${a}|${q}`) ?? [];
            const fb = byUserQ.get(`${b}|${q}`) ?? [];
            const hit = fa.some((x) => fb.some((y) =>
              Math.abs(x.createdAt.getTime() - y.createdAt.getTime()) <= t.coordWindowMs &&
              Math.abs(x.probability - y.probability) <= t.coordProbTolerance));
            if (hit) matched.push(q);
          }
        }
        if (matched.length < t.coordMinQuestions) continue;
        // 같은 쌍이 여러 IP 에서 잡혀도 한 번만 계산에 반영(IP 는 모음)
        for (const [u, p] of [[a, b], [b, a]] as const) {
          const e = acc.get(u) ?? { ips: new Set(), partners: new Set(), questions: new Set() };
          e.ips.add(ip); e.partners.add(p); matched.forEach((q) => e.questions.add(q));
          acc.set(u, e);
        }
        seenPair.add(pk);
      }
    }
  }
  return [...acc].map(([userId, e]) => ({
    userId, reason: "coordinated_forecasts" as const,
    details: {
      sharedIps: [...e.ips], partnerUserIds: [...e.partners], questionIds: [...e.questions],
      matchedQuestionCount: e.questions.size,
      windowMinutes: t.coordWindowMs / 60000, probTolerancePp: t.coordProbTolerance,
    },
  }));
}

/** ③ 가입 후 1시간 내 서로 다른 질문 20개 이상 예측 */
export function detectSignupBursts(
  users: { id: string; createdAt: Date }[],
  forecasts: ForecastRow[],
  t = ABUSE_THRESHOLDS,
): NewFlag[] {
  const created = new Map(users.map((u) => [u.id, u.createdAt.getTime()]));
  const qs = new Map<string, Set<string>>();
  for (const f of forecasts) {
    const c = created.get(f.userId);
    if (c === undefined) continue;
    const dt = f.createdAt.getTime() - c;
    if (dt < 0 || dt > t.burstWindowMs) continue;
    const s = qs.get(f.userId) ?? new Set();
    s.add(f.questionId);
    qs.set(f.userId, s);
  }
  const out: NewFlag[] = [];
  for (const [userId, s] of qs) {
    if (s.size >= t.burstMinQuestions) {
      out.push({ userId, reason: "signup_burst", details: { questionCount: s.size, windowMinutes: t.burstWindowMs / 60000 } });
    }
  }
  return out;
}
