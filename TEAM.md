# 팀 운영 문서 — 국제정세 예측 플랫폼 MVP

원본 기획: 「국제정세·정치 예측 플랫폼 실행계획」 (Claude Doc). 이 저장소는 그 문서의 "제품·MVP 범위" 8개 기능을 구현한다.

## 제품 한 줄
국제정세 질문에 확률(1~99%)을 입력하고, 판정 후 시간가중 브라이어 점수로 순위를 매기는 **무료** 웹 서비스. 단순 평균과 과거 정확도로 가중한 "정예 예측"을 공개한다.

## 절대 규칙 (법률 검토 설계 원칙 — 어기면 코드 리뷰에서 반려)
1. 참가비, 포인트 유료 판매, 포인트 현금화, 이용자 간 양도 **기능 자체를 만들지 않는다.** 지갑·포인트·결제 테이블 없음.
2. 경품은 시즌 정확도(브라이어) 상위자에게만. **무작위 추첨 금지.**
3. (2단계) 유료 구독은 분석 기능만. 구독과 경품 자격 연결 금지.
4. 국내 공직선거(대선·총선·지선·재보선) 당락·정당 지지도 질문 금지. 해외 선거와 정책·외교만.
5. UI·코드 문자열에 "베팅·배당·잭팟·판돈" 금지 → "예측·확률·점수". (변수명도 `bet`, `odds`, `payout` 금지)
6. 본인인증은 경품 수령 단계에만.

## 기술 스택
- Next.js **16** App Router (cacheComponents 꺼짐 → 일반 동적 렌더링) (`src/app`), React 19, TypeScript, Tailwind v4
  - **주의: 학습 데이터와 다른 버전.** `cookies()`, `headers()`, `params`, `searchParams` 는 모두 `await` 필요. 미들웨어는 `proxy.ts`. 문서: `node_modules/next/dist/docs/`
- PostgreSQL 16 (로컬) + Drizzle ORM (`drizzle-orm/postgres-js`). 운영은 Supabase 예정.
- 테스트: Vitest (`npm test`), `src/**/*.test.ts`. DB 테스트는 `TEST_DATABASE_URL` 사용.
- 차트 라이브러리 없음 — 순수 SVG.

## 명령어
```
npm run dev          # 개발 서버
npm run typecheck    # tsc
npm run lint
npm test             # vitest
npm run db:push      # 스키마 반영 (팀장만)
npm run db:seed      # 시드
```
DB: `postgres://forecast:forecast@localhost:5432/forecast` (테스트: `forecast_test`). 서버가 꺼져 있으면 `service postgresql start`.

## 팀과 소유 영역 (자기 영역 밖 파일은 수정 금지 — 필요하면 보고서에 요청)

| 역할 | 소유 파일 |
| --- | --- |
| **팀장 (Opus)** | `src/db/**`, `src/lib/auth/**`, `src/app/layout.tsx`, `src/app/(site)/layout.tsx`, `src/app/(site)/login|signup|banned`, `src/components/SiteHeader.tsx`, `src/components/auth/**`, 설정 파일, `TEAM.md`, 통합·QA |
| **팀원1 백엔드·스코어링** | `src/lib/scoring/**`, `src/lib/questions/**`, `src/lib/forecasts/**` (+ 테스트) |
| **팀원2 사용자 화면** | `src/app/(site)/page.tsx`, `src/app/(site)/questions/**`, `src/app/(site)/leaderboard/**`, `src/app/(site)/me/**`, `src/components/forecast/**`, `src/components/ui/**` |
| **팀원3 관리자·무결성** | `src/app/(site)/admin/**`, `src/lib/admin/**` (+ 테스트) |
| **팀원4 공개 데이터·준법** | `src/lib/compliance/**`, `src/components/charts/**`, `src/app/embed/**`, `src/app/api/public/**`, `src/app/(site)/dashboard/**`, `src/app/(site)/terms|privacy|rules/**`, `scripts/seed.ts` |

## 계약 (스텁이 이미 있음 — 시그니처 변경 금지, 구현만)
- `src/lib/scoring/index.ts` — 브라이어, 집계, 리더보드 (팀원1)
- `src/lib/questions/queries.ts` — 질문 목록·상세 (팀원1)
- `src/lib/forecasts/service.ts` — 예측 제출·이력 (팀원1)
- `src/lib/compliance/index.ts` — 질문·텍스트 준법 검사 (팀원4)
- `src/lib/admin/disputes.ts` — 이의제기 제출 (팀원3)
- `src/components/charts/ProbabilityChart.tsx` — 확률 추이 차트 (팀원4)

다른 팀원의 스텁은 지금 `throw` 한다. 동시에 작업하므로 **남의 함수가 아직 없을 수 있다** — 시그니처대로 호출하는 코드만 쓰고, 자기 단위 테스트는 자기 순수 함수 위주로 한다. 통합 테스트는 팀장이 한다.

인증: `import { getCurrentUser, requireUser, requireAdmin } from "@/lib/auth/session"` (서버 전용).

## 점수 규칙 (팀원1 구현, 모두 참고)
- 시간가중 브라이어: 사용자의 첫 예측 시각 ~ 마감(closeAt) 구간에서, 각 예측이 유지된 시간 비율로 `(p-o)^2` 를 가중평균. 마감 후 예측은 무시.
- 정예 가중치: 판정 질문 ≥5개인 사용자만. `w = max(0, 0.25 - 평균브라이어)` (0.25 = 50% 찍기). 모두 0이면 elite=null.
- 집계 mean/elite 는 각 사용자 **최신** 예측만 사용.
- 리더보드: 기간 내 판정된 질문의 평균 브라이어 오름차순. 최소 판정 질문 수: all 5, month 3, season 5.
- 월 경계는 KST(Asia/Seoul).

## 완료 기준 (각 팀원 공통)
1. `npm run typecheck` 와 `npx eslint <내 파일>` 통과.
2. 자기 순수 로직에 Vitest 테스트 작성·통과.
3. UI 문구는 한국어. 금칙어 없음.
4. 마지막에 보고서: 만든 파일, 계약 외 요청사항, 알려진 한계.
5. **git commit 하지 말 것** (팀장이 통합 후 커밋).

---

## 2차 작업 (B2B 데이터·운영 자동화)

| 역할 | 추가 소유 파일 |
| --- | --- |
| **팀장** | 스키마(api_keys 확장, api_usage, benchmarks, login_attempts, job_runs), 로그인 시도 제한, `drizzle/` 마이그레이션, `README.md`·배포 가이드 |
| **팀원1** | `src/lib/jobs/**`, `src/app/api/cron/**` |
| **팀원2** | `e2e/**`, `playwright.config.ts`, 기존 사용자 화면의 모바일·접근성 수정 |
| **팀원3** | `src/lib/apikeys/**`, `src/lib/benchmarks/**`, `src/app/(site)/admin/api-keys/**`, `src/app/(site)/admin/benchmarks/**` (관리자 네비 링크 추가는 admin layout 수정 허용) |
| **팀원4** | `src/app/api/v1/**`, `src/app/(site)/developers/**`, 대시보드 정확도 비교 추가(`src/app/(site)/dashboard/**`) |

새 계약 스텁: `src/lib/apikeys/index.ts`, `src/lib/benchmarks/index.ts` (팀원3 구현, 팀원4 호출).
환경변수: `CRON_SECRET` (정기 작업 호출 인증), `NEXT_PUBLIC_SITE_URL` (운영 절대 URL).

---

## 3차 작업 (질문 운영 도구·이용자 성장)

| 역할 | 추가 소유 파일 |
| --- | --- |
| **팀원1** | `getUserCalibration`, `getUserScoreHistory` 구현 (scoring), 질문 중복 탐지용 `src/lib/questions/similar.ts` |
| **팀원2** | `/me` 개인 정확도 그래프·보정 표, 질문 공유 버튼, 알림 설정 없이 가능한 범위의 이용자 화면 |
| **팀원3** | `src/lib/admin/bulk.ts`, `/admin/questions/import`, 질문 생성 폼의 템플릿 선택 |
| **팀원4** | SEO·공유: `src/app/sitemap.ts`, `robots.ts`, OG 이미지(`src/app/(site)/questions/[slug]/opengraph-image.tsx`), 메타데이터(해당 파일 한정 수정 허용) |

---

## 4차 작업 (게임화 A단계 + 연령 정책)

**결정(사용자)**: 무료 가입은 누구나, 유료 가입은 만 19세 이상. 나머지는 팀장 권고안.
**팀장 보정**: 만 14세 미만은 법정대리인 동의 절차 구현 전까지 가입 차단 (`MIN_SIGNUP_AGE`, `src/lib/policy/age.ts`). 유료=편의 기능만, 출제권·경품·순위와 완전 분리. 결제 연동은 아직 없음(자격 게이트만).
**레드라인**: 돈으로 등급·XP 구매 불가 / 무작위 보상(뽑기·랜덤박스·확률형) 금지 / 참여 XP 는 주간 상한, 정확도가 핵심 / 경품은 만 19세+본인인증만 (`canClaimPrize`).
**팀장 소유(수정 금지)**: `src/lib/policy/age.ts`, `src/lib/gamification/rules.ts`(+test), `src/db/schema.ts` 4차 테이블, 가입 폼/액션, 헤더.

| 역할 | 소유 파일 |
| --- | --- |
| **팀원1** | `src/lib/gamification/index.ts` 구현(+테스트), `submitForecast`/`scoreResolvedQuestion`/`runTick` 훅 연결 |
| **팀원2** | `/league`, `/me` 게임화 섹션(레벨·XP·티어·스트릭·배지), `/u/[name]` 공개 프로필, `e2e/helpers.ts` 가입 헬퍼(출생연도 필수) |
| **팀원3** | `/admin/members`(유료 회원 지정은 `canSubscribe` 통과 시만), `markAwardStatus` 에 `canClaimPrize` 검사, 리그 제외(banned/flagged) |
| **팀원4** | 규칙·약관·개인정보 문서 갱신(출생연도 수집, 만 14세 미만 제한, 유료 19+, 리그·XP 규칙은 rules.ts 상수에서 생성), 컴플라이언스 금칙어(뽑기·랜덤박스·가챠·확률형), `docs/legal-questions.md`, 시드 birthYear |

---

## 5차 작업 (보호자 동의 + 이용자 출제 B단계)

**사용자 결정**: 보호자 동의 절차 구현 / 4차 정리 / B단계 진행.
**설계(팀장)**
- 가입은 누구나. 만 14세 미만은 보호자 이메일 필수 → `users.guardianStatus='pending'`, 동의 전·거부 시 `isGuardianRestricted` → **예측·순위·리그·공개 프로필·출제 모두 제한**. 30일 내 미동의 시 계정 파기. 이메일 토큰은 **임시 수단**(보호자 신원 확인 불가, 법적 충분성 미확인) — 실제 발송 연동 전에는 `email_outbox` 적재 + 관리자 확인.
- 이용자 출제 자격(`src/lib/policy/hosting.ts` `HOST`): 만 19세+, 확정 30건+, 평균 Brier<0.20, 가입 30일+, 정상 계정. **유료 여부 무관**, 돈으로 불가. 주 2건·대기 3건 한도.
- 이용자 질문은 `origin='user'` draft → 운영팀 심사 승인 시 공개. **판정은 항상 운영팀**, 출제자는 자기 질문에 예측 불가. 이용자는 경품·보상 문구를 쓸 수 없다. 신고 5명 누적 시 자동 임시 비공개(`hiddenAt`) → 운영팀 복구/조치. 출제자 XP: 참여자 10명+ 질문당 +10, 주 30 상한.
- **공개 질문 노출 경로(목록·상세·API·사이트맵·임베드·OG)는 `hiddenAt IS NULL` 만, 그리고 draft 제외** (팀원1 점검).
**팀장 소유**: schema 5차 테이블, `policy/{age,hosting}.ts`, 가입 액션·폼, 헤더.

| 역할 | 소유 파일 |
| --- | --- |
| **팀원1** | `src/lib/hosting/index.ts` 구현·테스트, 질문 공개 쿼리의 `hiddenAt` 필터(`questions/queries`, public/v1 API, sitemap), `submitForecast` 에 ①출제자 본인 질문 예측 차단 ②`isGuardianRestricted` 차단, 순위·리그·공개프로필에서 보호자 제한 사용자 제외, tick 에 `ensureHostRights`·`awardHostXp` 연결 |
| **팀원2** | `/guardian/pending`(상태·재발송·보호자 안내), `/guardian/consent/[token]`(보호자용 동의/거부, 로그인 불필요), `/host`(자격 진행도 체크리스트·제출 폼·내 제출 목록·철회), 질문 상세 신고 버튼(사유 선택), "출제: 닉네임" 라벨(목록·상세·임베드), `/u/[name]` 에 출제 수, e2e 시나리오(보호자 동의·출제 제출) |
| **팀원3** | `src/lib/admin/hosting.ts` + `/admin/hosting`(심사 큐: 승인=질문 공개, 반려=사유, 출제권 부여·정지, 신고 큐: 조치/기각, 숨김 복구), `/admin/outbox`(대기 메일·동의 링크 확인, 발송 처리 표시), 관리자 내비 |
| **팀원4** | `src/lib/guardian/index.ts` 구현·테스트, `checkHostedQuestionCompliance` 구현(경품·보상·금전 유도, 외부 링크, 연락처, 개인 비방), 규칙·약관·개인정보 갱신(보호자 동의·이용자 출제 규정·신고·임시조치·삭제 요청), 4차 정리(개인정보 섹션 번호), `docs/legal-questions.md` 추가, tick 에 `expireAndPurgeConsents` 연결, 시드(출제자 자격 사용자 1~2명) |
