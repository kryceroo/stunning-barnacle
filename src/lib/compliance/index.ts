/** [계약] 법률 준수 검사 — 담당: 팀원4. 순수 함수(DB 접근 없음) */
export type ComplianceIssue = { code: "banned_term" | "domestic_election" | "personal_allegation"; message: string; match: string };

/** 질문 생성·수정 시 검사 (팀원3이 호출). 국내 공직선거·금칙어·개인 혐의 질문 차단 */
export function checkQuestionCompliance(q: { title: string; description: string; resolutionCriteria: string }):
  { ok: boolean; issues: ComplianceIssue[] } { void q; throw new Error("TODO 팀원4"); }

/** 이용자 입력(근거·이의제기) 검사 (팀원1·3이 호출). 베팅 용어·국내 선거 유도 문구 */
export function checkUserText(text: string): { ok: boolean; issues: ComplianceIssue[] } { void text; throw new Error("TODO 팀원4"); }
