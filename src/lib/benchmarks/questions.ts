import { desc, inArray } from "drizzle-orm";
import { db } from "@/db";
import { questions } from "@/db/schema";

/** 비교 확률 관리 화면용: 진행 중·마감·판정 완료 질문 */
export async function listBenchmarkableQuestions() {
  return db.select({ id: questions.id, title: questions.title, status: questions.status, closeAt: questions.closeAt })
    .from(questions).where(inArray(questions.status, ["open", "closed", "resolved"])).orderBy(desc(questions.closeAt)).limit(300);
}
