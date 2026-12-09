import { requireAdmin } from "@/lib/auth/session";
import { toKstLocalInput } from "@/lib/admin/datetime";
import { createQuestionAction } from "../actions";
import { QuestionForm } from "../QuestionForm";

export const metadata = { title: "새 질문" };

export default async function NewQuestionPage() {
  await requireAdmin();
  const now = new Date().getTime();
  const d = (days: number) => toKstLocalInput(new Date(now + days * 864e5));
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">새 질문</h1>
      <QuestionForm action={createQuestionAction} submitLabel="초안으로 저장" values={{
        title: "", description: "", category: "", resolutionCriteria: "", resolutionSource: "",
        openAt: d(0), closeAt: d(30), resolveBy: d(37),
      }} />
    </div>
  );
}
