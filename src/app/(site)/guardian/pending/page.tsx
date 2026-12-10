import { redirect } from "next/navigation";
import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { getGuardianState } from "@/lib/guardian";
import { formatKst } from "@/lib/admin/datetime";
import { ActionForm } from "../../admin/_components/ActionForm";
import { resendAction } from "./actions";

export const metadata: Metadata = { title: "보호자 동의 안내" };
export const dynamic = "force-dynamic";

export default async function GuardianPendingPage() {
  const user = await requireUser();
  const g = await getGuardianState(user.id);
  if (g.status === "none" || g.status === "approved") redirect("/");
  const rejected = g.status === "rejected";

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-5">
      <h1 className="text-2xl font-semibold">보호자 동의 {rejected ? "거부됨" : "대기 중"}</h1>

      <p
        role="status"
        data-testid="guardian-status"
        data-status={g.status}
        className={`rounded-lg border p-4 text-sm ${rejected ? "border-red-300 bg-red-50 text-red-900 dark:border-red-900 dark:bg-red-950 dark:text-red-200" : "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200"}`}
      >
        {rejected
          ? "보호자가 동의를 거부했습니다. 동의가 이루어지지 않으면 계정은 아래 기한에 삭제됩니다. 보호자와 상의한 뒤 동의 요청을 다시 보낼 수 있습니다."
          : "만 14세 미만은 보호자(법정대리인)의 동의가 필요합니다. 보호자 이메일로 보낸 동의 링크에서 동의가 확인되면 모든 기능을 이용할 수 있습니다."}
      </p>

      <dl className="grid gap-3 rounded-lg border border-zinc-200 p-4 text-sm sm:grid-cols-2 dark:border-zinc-800">
        <div><dt className="text-xs text-zinc-500">상태</dt><dd className="mt-0.5 font-medium">{rejected ? "거부" : "동의 대기"}</dd></div>
        <div><dt className="text-xs text-zinc-500">보호자 이메일</dt><dd className="mt-0.5 font-medium">{g.guardianEmailMasked ?? "-"}</dd></div>
        <div><dt className="text-xs text-zinc-500">동의 링크 만료</dt><dd className="mt-0.5 font-medium">{formatKst(g.expiresAt)}</dd></div>
        <div><dt className="text-xs text-zinc-500">미동의 시 계정 삭제 예정일</dt><dd className="mt-0.5 font-medium">{formatKst(g.purgeAt)}</dd></div>
      </dl>

      <section className="rounded-lg border border-zinc-200 p-4 text-sm dark:border-zinc-800">
        <h2 className="font-medium">동의 전에는 이용이 제한됩니다</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-zinc-700 dark:text-zinc-300">
          <li>예측 제출, 순위표·리그 참여, 공개 프로필이 제한됩니다.</li>
          <li>질문 출제와 신고도 할 수 없습니다.</li>
          <li>질문과 예측 현황 둘러보기는 가능합니다.</li>
          <li>기한 안에 동의가 없으면 계정과 관련 데이터가 삭제됩니다.</li>
        </ul>
      </section>

      <section className="rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
        <h2 className="text-sm font-medium">동의 요청 다시 보내기</h2>
        <p className="mb-2 mt-1 text-xs text-zinc-500">메일이 오지 않았거나 링크가 만료된 경우 새 링크를 보낼 수 있습니다. 이전 링크는 사용할 수 없게 됩니다. (일정 시간 간격, 횟수 제한 있음)</p>
        {g.canResend ? (
          <ActionForm action={resendAction} submitLabel="동의 요청 다시 보내기" pendingLabel="보내는 중…" />
        ) : (
          <p className="text-sm text-zinc-500">지금은 다시 보낼 수 없습니다. 잠시 뒤 다시 시도해 주세요.</p>
        )}
      </section>

      <p className="text-xs text-zinc-500">
        수집 항목과 철회·삭제 요청 방법은 <Link href="/privacy" className="underline">개인정보 처리방침</Link>을 참고하세요.
      </p>
    </div>
  );
}
