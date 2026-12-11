# 국제정세 예측 플랫폼 (MVP)

국제정세 질문에 확률(1~99%)을 입력하고, 판정 후 시간가중 브라이어 점수로 순위를 매기는 **무료** 예측 웹 서비스.
단순 평균과 과거 정확도로 가중한 "정예 예측"을 공개하고, B2B 데이터 API로 판매한다.

- 참가비·유료 포인트·현금화·양도 없음. 경품은 시즌 정확도 상위자에게만(추첨 없음).
- 국내 공직선거 질문은 다루지 않는다(질문 생성 시 자동 차단).
- 팀 규칙·소유 영역: [TEAM.md](TEAM.md)

## 로컬 실행

```bash
npm install
service postgresql start            # PostgreSQL 16
cp .env.example .env.local          # 값 채우기 (아래 표)
npm run db:migrate                  # 또는 개발 중엔 npm run db:push
npm run db:seed                     # 데모 데이터: 질문 50개, 사용자 30명
npm run dev                         # http://localhost:3000
```

시드 계정: 관리자 `admin@seed.local` / `admin1234`, 사용자 `user01@seed.local` ~ `user30@seed.local` / `demo1234`.
시드는 **로컬 DB(localhost) 전용**이다. 이 비밀번호는 공개돼 있으므로 운영·원격 DB 에는 시드 데이터를 넣지 않는다.

## 환경변수

| 이름 | 용도 |
| --- | --- |
| `DATABASE_URL` | PostgreSQL 접속 주소 (운영: Supabase 의 connection pooler 주소) |
| `TEST_DATABASE_URL` | 테스트 전용 DB |
| `CRON_SECRET` | `/api/cron/tick` 호출 인증. Vercel Cron 은 이 값을 `Authorization: Bearer` 로 자동 전송 |
| `NEXT_PUBLIC_SITE_URL` | 운영 절대 주소 (예: `https://example.kr`). 위젯 iframe 안 링크에 필요 |

## 검사

```bash
npm run typecheck
npm run lint
npm test          # Vitest 단위·DB 테스트 (TEST_DATABASE_URL 사용)
npm run e2e       # Playwright E2E (개발 서버 3100 포트 자동 실행)
```

## 배포 (Vercel + Supabase)

1. Supabase 프로젝트 생성 → Database 설정에서 **Transaction pooler** 접속 주소를 `DATABASE_URL` 로 사용.
2. 로컬에서 운영 DB에 마이그레이션 적용: `DATABASE_URL=<운영주소> npx drizzle-kit migrate`.
3. Vercel 에 저장소 연결 → 위 환경변수 등록 → 배포.
4. `vercel.json` 의 크론이 15분마다 `/api/cron/tick` 을 호출한다(마감 처리, 일일 스냅샷, 어뷰징 스캔, 오래된 기록 정리).
   Vercel 요금제에 따라 크론 최소 주기가 다르다 — 무료 요금제는 하루 1회만 허용될 수 있으니 배포 전에 확인.
5. 첫 관리자 지정: 가입 후 DB에서 `update users set role='admin' where email='...'`.

스키마 변경 절차: `src/db/schema.ts` 수정 → `npx drizzle-kit generate --name <변경명>` → 생성된 SQL 검토 → 커밋 → 배포 전 `migrate`.

## 구조

| 경로 | 내용 |
| --- | --- |
| `src/db/schema.ts` | DB 스키마 (Drizzle) |
| `src/lib/scoring` | 브라이어 점수, 평균·정예 집계, 순위표 |
| `src/lib/forecasts`, `src/lib/questions` | 예측 제출 검증, 질문 조회 |
| `src/lib/admin` | 질문 관리·판정, 이의제기, 어뷰징 탐지, 시즌 경품·원천징수 |
| `src/lib/compliance` | 금칙어·국내 선거·개인 혐의 질문 검사 |
| `src/lib/apikeys`, `src/lib/benchmarks` | B2B API 키, 외부 비교 확률 |
| `src/lib/jobs` | 정기 작업 |
| `src/app/(site)` | 사용자·관리자 화면 |
| `src/app/embed` | 기사 삽입용 위젯 (iframe 허용) |
| `src/app/api/public` | 무료 공개 API |
| `src/app/api/v1` | B2B API (API 키 필요) |

## 출시 전 남은 일 (코드 밖)

- 법무법인 의견서: 사행행위규제법·게임산업법·공직선거법 3개 쟁점.
- 세무 확인: 경품 상금의 필요경비 80% 의제 적용 여부 (적용 시 25만 원까지 비과세).
- 약관·개인정보 처리방침 법무 검토, 개인정보 보호책임자 지정.
- 경품 수령용 본인인증 업체 계약 (`users.identity_hash` 에 CI 해시 저장 예정).
