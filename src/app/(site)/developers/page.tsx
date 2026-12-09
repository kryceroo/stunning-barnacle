import type { Metadata } from "next";
import { siteOrigin } from "@/lib/site";

export const metadata: Metadata = { title: "개발자 문서" };
export const dynamic = "force-dynamic";

const Code = ({ children }: { children: string }) => (
  <pre className="mt-2 overflow-x-auto rounded border border-zinc-200 bg-zinc-50 p-3 text-xs dark:border-zinc-800 dark:bg-zinc-900"><code>{children}</code></pre>
);

const Param = ({ name, children }: { name: string; children: React.ReactNode }) => (
  <li><code className="rounded bg-zinc-100 px-1 dark:bg-zinc-800">{name}</code> — {children}</li>
);

const QUESTIONS_EXAMPLE = `{
  "questions": [
    {
      "slug": "us-fed-cut-2027q1",
      "title": "미 연준은 2027년 1분기에 기준금리를 인하할까?",
      "category": "rates_tariffs",
      "status": "resolved",
      "openAt": "2026-10-01T00:00:00.000Z",
      "closeAt": "2027-01-28T00:00:00.000Z",
      "resolveBy": "2027-02-05T00:00:00.000Z",
      "result": { "outcome": true, "resolvedAt": "2027-02-01T03:00:00.000Z" },
      "aggregate": {
        "mean": 0.62, "meanPercent": 62,
        "elite": 0.7, "elitePercent": 70,
        "forecasterCount": 148,
        "updatedAt": "2027-01-27T23:50:00.000Z"
      }
    }
  ],
  "count": 1, "limit": 100, "offset": 0
}`;

const SERIES_EXAMPLE = `{
  "slug": "us-fed-cut-2027q1",
  "interval": "day",
  "count": 2,
  "points": [
    { "timestamp": "2026-12-01T23:50:00.000Z", "mean": 0.55, "elite": 0.61, "forecasterCount": 90 },
    { "timestamp": "2026-12-02T23:50:00.000Z", "mean": 0.57, "elite": null, "forecasterCount": 96 }
  ]
}`;

const CSV_EXAMPLE = `slug,title,category,close_at,resolved_at,outcome,closing_mean,closing_elite,mean_brier_of_crowd,elite_brier
us-fed-cut-2027q1,"미 연준은 2027년 1분기에 기준금리를 인하할까?",rates_tariffs,2027-01-28T00:00:00.000Z,2027-02-01T03:00:00.000Z,yes,0.62,0.7,0.1444,0.09`;

const ACCURACY_EXAMPLE = `{
  "resolvedQuestions": 40,
  "basis": "마감 직전 집계 / 마감 직전 외부 관측값. 브라이어는 낮을수록 좋음.",
  "ours": { "questions": 38, "meanBrier": 0.171, "eliteQuestions": 30, "eliteBrier": 0.149 },
  "benchmarks": [
    {
      "source": "Polymarket",
      "comparableQuestions": 12,
      "benchmarkBrier": 0.158,
      "ourMeanBrier": 0.166,
      "eliteComparableQuestions": 10,
      "ourEliteBrier": 0.141,
      "benchmarkBrierOnEliteSet": 0.152,
      "ourMeanBrierOnEliteSet": 0.160
    }
  ]
}`;

const ERROR_EXAMPLE = `HTTP/1.1 429 Too Many Requests
Retry-After: 23
X-RateLimit-Limit: 60

{ "error": { "code": "rate_limited", "message": "분당 요청 한도를 초과했습니다." } }`;

export default async function DevelopersPage() {
  const origin = await siteOrigin();
  const widget = `<iframe src="${origin}/embed/q/{slug}" width="100%" height="320" style="border:0;max-width:560px" loading="lazy" title="국제정세 예측 위젯"></iframe>`;

  return (
    <article className="max-w-3xl space-y-10 text-sm leading-relaxed">
      <header>
        <h1 className="text-2xl font-bold">개발자 문서</h1>
        <p className="mt-1 text-zinc-500">
          국제정세 질문에 대한 평균·정예 예측 확률과 판정 결과를 제공합니다. 키 없이 쓰는 공개 API·위젯과, 키가 필요한 B2B API(v1)가 있습니다. 기준 주소는 <code>{origin}</code> 입니다.
        </p>
      </header>

      <section aria-labelledby="auth-h">
        <h2 id="auth-h" className="text-lg font-semibold">인증 (v1)</h2>
        <p className="mt-1">모든 <code>/api/v1/*</code> 요청에 발급받은 키를 Bearer 토큰으로 보내야 합니다.</p>
        <Code>{`curl -H "Authorization: Bearer $FORECAST_API_KEY" "${origin}/api/v1/questions?status=open"`}</Code>
        <div role="alert" className="mt-3 rounded border border-amber-400 bg-amber-50 p-3 text-amber-900 dark:border-amber-600 dark:bg-amber-950 dark:text-amber-100">
          <p className="font-semibold">키는 서버에서만 사용하세요.</p>
          <p className="mt-1">브라우저 코드, 모바일 앱, 공개 저장소에 키를 넣지 마세요. 브라우저에서 호출이 가능하도록 CORS 는 열려 있지만, 이는 서버 간 호출 편의를 위한 것이며 키를 클라이언트에 노출해도 된다는 뜻이 아닙니다. 노출이 의심되면 즉시 폐기를 요청하세요. 화면에 보여 줄 데이터는 서버에서 받아 가공해 전달하세요.</p>
        </div>
      </section>

      <section aria-labelledby="limits-h">
        <h2 id="limits-h" className="text-lg font-semibold">사용량 제한</h2>
        <ul className="mt-1 list-disc pl-5">
          <li>키마다 분당 요청 한도가 있습니다(파일럿 기본 60회). 모든 응답에 <code>X-RateLimit-Limit</code> 헤더로 한도가 표시됩니다.</li>
          <li>초과하면 <code>429</code> 와 <code>Retry-After</code>(초) 헤더가 반환됩니다. 그 시간만큼 기다린 뒤 다시 요청하세요.</li>
          <li>키가 확인된 모든 요청(실패 포함)은 사용량으로 기록됩니다.</li>
          <li>모든 v1 응답은 <code>Cache-Control: no-store</code> 입니다. 필요하면 호출 측에서 캐시하세요.</li>
        </ul>
      </section>

      <section aria-labelledby="ep-h" className="space-y-8">
        <h2 id="ep-h" className="text-lg font-semibold">엔드포인트 (v1)</h2>

        <div>
          <h3 className="font-mono font-semibold">GET /api/v1/questions</h3>
          <p className="mt-1">질문 목록과 현재 평균·정예 확률, 예측자 수, 판정 결과. 초안(draft) 질문은 포함되지 않습니다.</p>
          <ul className="mt-1 list-disc pl-5">
            <Param name="status">open, closed, resolved, annulled 중 하나. 생략하면 전체.</Param>
            <Param name="category">us_china, russia_ukraine, middle_east, us_politics, north_korea, japan_europe, rates_tariffs.</Param>
            <Param name="updated_since">ISO 8601 시각. 그 이후 새 집계가 생겼거나, 판정되었거나, 개설된 질문만.</Param>
            <Param name="limit, offset">페이지네이션. limit 기본 100, 최대 500.</Param>
          </ul>
          <Code>{QUESTIONS_EXAMPLE}</Code>
          <p className="mt-1 text-zinc-500">확률은 0~1 실수(<code>mean</code>, <code>elite</code>)와 % 환산값(<code>*Percent</code>)을 함께 제공합니다. <code>elite</code> 는 자격자가 없으면 <code>null</code>, <code>result.outcome</code> 은 미판정이면 <code>null</code> 입니다.</p>
        </div>

        <div>
          <h3 className="font-mono font-semibold">GET /api/v1/questions/{"{slug}"}/series</h3>
          <p className="mt-1">평균·정예 확률 시계열(오래된 순).</p>
          <ul className="mt-1 list-disc pl-5">
            <Param name="from, to">ISO 8601 시각(양 끝 포함). 생략하면 전체 기간.</Param>
            <Param name="interval">raw(기본, 집계 스냅샷 전부) | hour | day. 다운샘플은 UTC 기준 구간의 마지막 값을 쓰며, 시각은 그 값의 실제 관측 시각입니다.</Param>
          </ul>
          <Code>{SERIES_EXAMPLE}</Code>
        </div>

        <div>
          <h3 className="font-mono font-semibold">GET /api/v1/export.csv</h3>
          <p className="mt-1">판정 완료 질문 일괄 내려받기(스트리밍, UTF-8 BOM 포함, 최대 20,000행). 집계값은 모두 <b>마감 직전</b> 기준입니다.</p>
          <ul className="mt-1 list-disc pl-5">
            <Param name="status">resolved 만 지원(기본값).</Param>
            <Param name="from, to">판정 시각(resolved_at) 범위, ISO 8601.</Param>
          </ul>
          <p className="mt-1">열: <code>slug, title, category, close_at, resolved_at, outcome(yes|no), closing_mean, closing_elite, mean_brier_of_crowd, elite_brier</code>. 마감 전 집계가 없으면 해당 칸은 비어 있습니다. <code>mean_brier_of_crowd</code> 는 마감 직전 평균 확률의 브라이어, <code>elite_brier</code> 는 마감 직전 정예 확률의 브라이어입니다.</p>
          <Code>{CSV_EXAMPLE}</Code>
        </div>

        <div>
          <h3 className="font-mono font-semibold">GET /api/v1/accuracy</h3>
          <p className="mt-1">우리 평균·정예 예측과 외부 비교 확률(해외 예측시장·언론 전망 등)의 출처별 평균 브라이어. 같은 질문 집합에서만 비교하며, 출처마다 비교 가능한 질문 수를 함께 제공합니다. 정예 값은 자격자가 있는 질문에서만 존재하므로 정예 비교는 그 부분집합(<code>*OnEliteSet</code>)에서 이루어집니다.</p>
          <Code>{ACCURACY_EXAMPLE}</Code>
        </div>
      </section>

      <section aria-labelledby="err-h">
        <h2 id="err-h" className="text-lg font-semibold">오류 코드</h2>
        <p className="mt-1">오류 본문은 <code>{`{ "error": { "code", "message" } }`}</code> 형식입니다.</p>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full min-w-[28rem] text-left">
            <thead className="text-xs text-zinc-500"><tr><th className="py-1 font-normal">HTTP</th><th className="font-normal">code</th><th className="font-normal">의미</th></tr></thead>
            <tbody>
              {[
                ["400", "invalid_parameter", "쿼리 파라미터 형식 오류"],
                ["401", "unauthorized / invalid_key", "키 없음, 형식 오류, 유효하지 않거나 폐기된 키"],
                ["404", "not_found", "없는 질문(초안 포함)"],
                ["429", "rate_limited", "분당 한도 초과 — Retry-After 참고"],
                ["500", "internal_error", "서버 오류 — 잠시 후 재시도"],
              ].map(([h, c, m]) => (
                <tr key={c} className="border-t border-zinc-200 dark:border-zinc-800"><td className="py-1 tabular-nums">{h}</td><td className="font-mono text-xs">{c}</td><td>{m}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        <Code>{ERROR_EXAMPLE}</Code>
      </section>

      <section aria-labelledby="def-h">
        <h2 id="def-h" className="text-lg font-semibold">정예 예측과 브라이어 점수</h2>
        <ul className="mt-1 list-disc pl-5 space-y-1">
          <li><b>평균</b>: 각 예측자의 최신 확률의 단순 평균.</li>
          <li><b>정예 예측</b>: 과거에 판정된 질문 5개 이상에서 점수를 쌓은 예측자만 대상으로, 평균 브라이어가 좋을수록 큰 가중치를 주는 가중평균. 가중치는 <code>max(0, 0.25 − 평균 브라이어)</code> 입니다(0.25 는 항상 50% 로 답한 경우). 자격자가 없거나 가중치가 모두 0 이면 <code>null</code>.</li>
          <li><b>브라이어 점수</b>: (예측 확률 − 결과)<sup>2</sup>, 결과는 YES=1, NO=0. 낮을수록 좋고 50% 고정은 0.25. 이 API 의 정확도 비교는 마감 직전 집계값으로 계산한 단일 시점 점수입니다.</li>
          <li>소규모 표본에서의 점수 차이는 우연일 수 있으므로 질문 수를 함께 확인하세요. 과거 성과가 미래 성과를 보장하지 않습니다.</li>
          <li>응답에는 예측자의 이메일·계정 ID·닉네임 등 개인 식별 정보가 포함되지 않습니다.</li>
        </ul>
      </section>

      <section aria-labelledby="pub-h">
        <h2 id="pub-h" className="text-lg font-semibold">공개 API와 위젯 (키 불필요)</h2>
        <p className="mt-1">무료 노출용입니다. 인증이 없고 CDN 캐시(약 1분)가 적용되며, 더 자주 갱신하거나 시계열·일괄 내려받기가 필요하면 v1 을 사용하세요.</p>
        <ul className="mt-1 list-disc pl-5">
          <li><code>GET /api/public/questions?status=&amp;category=</code> — 질문 목록과 현재 집계</li>
          <li><code>GET /api/public/questions/{"{slug}"}</code> — 질문 상세와 집계 시계열</li>
          <li><code>GET /api/public/questions/{"{slug}"}/history.csv</code> — 시계열 CSV</li>
        </ul>
        <p className="mt-3">위젯: 아래 iframe 을 블로그·기사에 붙이면 해당 질문의 현재 평균·정예 확률이 표시됩니다.</p>
        <Code>{widget}</Code>
      </section>

      <section aria-labelledby="pilot-h">
        <h2 id="pilot-h" className="text-lg font-semibold">파일럿 문의</h2>
        <p className="mt-1">증권사·리서치·연구기관 대상 무료 파일럿 키를 발급해 드립니다. 문의 연락처는 준비 중입니다.</p>
      </section>
    </article>
  );
}
