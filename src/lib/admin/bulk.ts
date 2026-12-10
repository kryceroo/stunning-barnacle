/** [계약] 질문 일괄 입력·템플릿 — 담당: 팀원3 */
import type { Category } from "@/db/schema";

export type BulkRow = {
  title: string; category: Category; description?: string;
  resolutionCriteria: string; resolutionSource: string;
  /** KST "YYYY-MM-DD HH:mm" */
  openAt: string; closeAt: string; resolveBy: string;
};
export type BulkRowResult =
  | { row: number; ok: true; warnings: string[] }
  | { row: number; ok: false; errors: string[] };

/** CSV 텍스트(헤더: title,category,description,resolution_criteria,resolution_source,open_at,close_at,resolve_by) 파싱. category 는 키(us_china…) 또는 한글 라벨 둘 다 허용. 따옴표·쉼표·줄바꿈 처리 */
export function parseBulkCsv(text: string): { rows: BulkRow[]; errors: { row: number; message: string }[] } { void text; throw new Error("TODO 팀원3"); }

/** 저장 없이 검증(준법 검사·날짜·중복 제목 경고). dryRun 미리보기용 */
export async function validateBulk(rows: BulkRow[]): Promise<BulkRowResult[]> { void rows; throw new Error("TODO 팀원3"); }

/** 전부 통과한 경우에만 draft 로 일괄 생성(한 트랜잭션). 하나라도 실패하면 아무것도 만들지 않고 결과 반환 */
export async function createBulkDrafts(rows: BulkRow[], adminId: string):
  Promise<{ ok: true; ids: string[] } | { ok: false; results: BulkRowResult[] }> { void rows; void adminId; throw new Error("TODO 팀원3"); }

export type QuestionTemplate = { key: string; label: string; titlePattern: string; criteriaPattern: string; sourceHint: string; category?: Category };
/** 내장 템플릿 목록 (예: 금리 결정, 정상회담 개최, 제재 발표, 선거 결과(해외), 지표 임계값 돌파) */
export const QUESTION_TEMPLATES: QuestionTemplate[] = [];
