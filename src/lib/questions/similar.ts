import { desc, ne } from "drizzle-orm";
import { db } from "@/db";
import { questions } from "@/db/schema";
import { similarity } from "./similarity";

export { similarity } from "./similarity";

export type SimilarQuestion = { id: string; slug: string; title: string; status: string; score: number };

export const SIMILAR_MIN_SCORE = 0.5;
const SCAN_LIMIT = 500;

/**
 * 제목이 비슷한 기존 질문(draft 포함, annulled 제외). 최근 500개 제목만 읽어 JS 로 비교.
 * score >= 0.5 만, 점수 내림차순. limit 기본 5.
 */
export async function findSimilarQuestions(
  title: string, opts: { limit?: number; excludeId?: string } = {},
): Promise<SimilarQuestion[]> {
  const limit = opts.limit ?? 5;
  if (limit <= 0 || title.trim() === "") return [];
  const rows = await db
    .select({ id: questions.id, slug: questions.slug, title: questions.title, status: questions.status })
    .from(questions)
    .where(ne(questions.status, "annulled"))
    .orderBy(desc(questions.createdAt))
    .limit(SCAN_LIMIT);
  return rows
    .filter((r) => r.id !== opts.excludeId)
    .map((r) => ({ ...r, score: similarity(title, r.title) }))
    .filter((r) => r.score >= SIMILAR_MIN_SCORE)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}
