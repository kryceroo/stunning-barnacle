import { and, eq, gt, inArray, lte, or, type SQL } from "drizzle-orm";
import { questions } from "@/db/schema";
import type { QuestionStatus } from "@/db/schema";

/** 정기 작업이 돌기 전에도 화면이 맞도록: open 이지만 마감 시각이 지났으면 "closed" 로 본다 */
export function effectiveStatus(status: QuestionStatus, closeAt: Date, now: Date = new Date()): QuestionStatus {
  return status === "open" && closeAt.getTime() <= now.getTime() ? "closed" : status;
}

/** 실효 상태 기준 필터 조건 */
export function effectiveStatusCondition(statuses: QuestionStatus[], now: Date): SQL | undefined {
  const parts: SQL[] = [];
  const plain: QuestionStatus[] = [];
  for (const s of statuses) {
    if (s === "open") parts.push(and(eq(questions.status, "open"), gt(questions.closeAt, now))!);
    else if (s === "closed") {
      parts.push(or(eq(questions.status, "closed"), and(eq(questions.status, "open"), lte(questions.closeAt, now)))!);
    } else plain.push(s);
  }
  if (plain.length) parts.push(inArray(questions.status, plain));
  return parts.length === 0 ? undefined : or(...parts);
}
