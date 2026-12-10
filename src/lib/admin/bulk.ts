/** 질문 일괄 입력·템플릿 — 담당: 팀원3. 순수 로직은 bulk-logic.ts */
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { questions } from "@/db/schema";
import {
  parseDates, validateRowsLocal, SIMILAR_WARN_SCORE, type BulkRow, type BulkRowResult,
} from "./bulk-logic";
import { baseSlug, slugCandidate } from "./questions-logic";

export {
  parseBulkCsv, QUESTION_TEMPLATES, MAX_BULK_ROWS, CSV_HEADER,
  type BulkRow, type BulkRowResult, type QuestionTemplate,
} from "./bulk-logic";

type SimilarFn = (title: string, opts: { limit?: number; excludeId?: string }) =>
  Promise<{ id: string; slug: string; title: string; status: string; score: number }[]>;

async function loadSimilar(): Promise<SimilarFn | null> {
  try {
    const mod = (await import("@/lib/questions/similar")) as { findSimilarQuestions?: SimilarFn };
    return mod.findSimilarQuestions ?? null;
  } catch { return null; }
}

/** 저장 없이 검증(준법 검사·날짜·중복 제목 경고). dryRun 미리보기용 */
export async function validateBulk(rows: BulkRow[], opts: { similar?: SimilarFn | false } = {}): Promise<BulkRowResult[]> {
  const results = validateRowsLocal(rows);
  const similar = opts.similar === false ? null : opts.similar ?? (await loadSimilar());
  if (!similar) {
    return results.map((r) => (r.ok ? { ...r, warnings: ["유사 질문 중복 검사를 건너뛰었습니다"] } : r));
  }
  return Promise.all(results.map(async (r, i) => {
    if (!r.ok) return r;
    try {
      const hits = await similar(rows[i].title, { limit: 3 });
      const warnings = hits.filter((h) => h.score >= SIMILAR_WARN_SCORE)
        .map((h) => `기존 질문과 유사합니다 (${Math.round(h.score * 100)}%): ${h.title}`);
      return { ...r, warnings };
    } catch {
      return { ...r, warnings: ["유사 질문 중복 검사를 건너뛰었습니다"] };
    }
  }));
}

/** 전부 통과한 경우에만 draft 로 일괄 생성(한 트랜잭션). 하나라도 실패하면 아무것도 만들지 않고 결과 반환 */
export async function createBulkDrafts(rows: BulkRow[], adminId: string):
  Promise<{ ok: true; ids: string[] } | { ok: false; results: BulkRowResult[] }> {
  const results = await validateBulk(rows, { similar: false });
  if (rows.length === 0) return { ok: false, results: [{ row: 0, ok: false, errors: ["생성할 행이 없습니다"] }] };
  if (results.some((r) => !r.ok)) return { ok: false, results };
  try {
    const ids = await db.transaction(async (tx) => {
      const out: string[] = [];
      for (const r of rows) {
        const d = parseDates(r)!;
        const base = baseSlug(r.title);
        let slug = "";
        for (let i = 0; i < 12; i++) {
          const cand = i < 11 ? slugCandidate(base, i) : `q-${crypto.randomUUID().slice(0, 8)}`;
          const hit = await tx.select({ id: questions.id }).from(questions).where(eq(questions.slug, cand)).limit(1);
          if (!hit.length) { slug = cand; break; }
        }
        const [row] = await tx.insert(questions).values({
          slug, title: r.title.trim(), description: (r.description ?? "").trim(), category: r.category,
          resolutionCriteria: r.resolutionCriteria.trim(), resolutionSource: r.resolutionSource.trim(),
          status: "draft", openAt: d.openAt, closeAt: d.closeAt, resolveBy: d.resolveBy, createdBy: adminId,
        }).returning({ id: questions.id });
        out.push(row.id);
      }
      return out;
    });
    return { ok: true, ids };
  } catch (e) {
    const msg = `저장 중 오류로 전체를 취소했습니다: ${(e as Error).message}`;
    return { ok: false, results: rows.map((_, i) => ({ row: i + 1, ok: false as const, errors: [msg] })) };
  }
}
