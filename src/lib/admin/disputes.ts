/** [계약] 이의제기 — 담당: 팀원3. 사용자 제출 UI는 팀원2가 질문 상세에 붙임 */
export type SubmitDisputeResult = { ok: true } | { ok: false; message: string };

/** 판정(resolvedAt) 후 48시간 안, 1인 1회, 본문 10~1000자, checkUserText 통과 */
export async function submitDispute(input: { userId: string; questionId: string; body: string }): Promise<SubmitDisputeResult> {
  void input; throw new Error("TODO 팀원3");
}

/** 이의제기 가능 여부 (UI 표시용) */
export async function canDispute(questionId: string, userId: string): Promise<{ allowed: boolean; reason?: string; deadline?: Date }> {
  void questionId; void userId; throw new Error("TODO 팀원3");
}
