import type { Metadata } from "next";
import Link from "next/link";
import { getConsentByToken } from "@/lib/guardian";
import { formatKst } from "@/lib/admin/datetime";
import { approveAction, rejectAction } from "./actions";

export const metadata: Metadata = { title: "보호자 동의", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ token: string }>; searchParams: Promise<{ done?: string; error?: string }> };

const box = "rounded-lg border border-zinc-200 p-4 text-sm dark:border-zinc-800";

function Notice({ title, children, tone = "info" }: { title: string; children: React.ReactNode; tone?: "info" | "ok" | "bad" }) {
  const c = tone === "ok" ? "border-emerald-300 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950"
    : tone === "bad" ? "border-red-300 bg-red-50 dark:border-red-900 dark:bg-red-950" : "border-zinc-300 bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900";
  return (
    <div className="mx-auto flex max-w-xl flex-col gap-3">
      <h1 className="text-2xl font-semibold">보호자 동의</h1>
      <div role="status" className={`rounded-lg border p-4 text-sm ${c}`}><b>{title}</b><div className="mt-1">{children}</div></div>
    </div>
  );
}

export default async function ConsentPage({ params, searchParams }: Props) {
  const { token } = await params;
  const sp = await searchParams;
  const view = await getConsentByToken(token);

  if (!view) return <Notice title="유효하지 않은 링크입니다" tone="bad">링크가 잘못되었거나 새 링크로 대체되었을 수 있습니다. 가장 최근에 받은 메일의 링크를 확인해 주세요.</Notice>;
  if (view.status === "expired") return <Notice title="링크가 만료되었습니다" tone="bad">자녀가 서비스의 보호자 동의 안내 화면에서 새 동의 요청을 보낼 수 있습니다.</Notice>;
  if (view.status === "superseded") return <Notice title="새 링크로 대체된 링크입니다" tone="bad">가장 최근에 받은 메일의 링크를 사용해 주세요.</Notice>;
  if (view.status === "approved" || sp.done === "approve")
    return <Notice title="동의가 완료되었습니다" tone="ok">{view.childDisplayName} 님의 서비스 이용에 동의하셨습니다. 이후 철회·삭제는 <Link href="/privacy" className="underline">개인정보 처리방침</Link>의 안내에 따라 요청하실 수 있습니다.</Notice>;
  if (view.status === "rejected" || sp.done === "reject")
    return <Notice title="동의를 거부하셨습니다" tone="bad">{view.childDisplayName} 님의 기능이 제한되며, 기한 안에 동의가 없으면 계정과 데이터가 삭제됩니다. 마음이 바뀌시면 자녀가 새 동의 요청을 보낼 수 있습니다.</Notice>;

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-5">
      <h1 className="text-2xl font-semibold">보호자(법정대리인) 동의 요청</h1>
      <p className="text-sm">
        만 14세 미만 이용자 <b data-testid="child-name">{view.childDisplayName}</b> 님이 국제정세 예측 서비스에 가입했습니다.
        개인정보 보호법에 따라 보호자의 동의가 필요합니다. 아래 내용을 확인한 뒤 선택해 주세요.
      </p>
      <p className="text-xs text-zinc-500">이 링크는 {formatKst(view.expiresAt)}(KST)까지 유효합니다.</p>

      <section className={box}>
        <h2 className="font-medium">동의하시는 내용</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-zinc-700 dark:text-zinc-300">
          <li>수집 항목: 이메일, 닉네임, 출생연도, 예측 기록</li>
          <li>이용 목적: 회원 식별, 예측 점수 산출, 순위·리그 운영</li>
          <li>경품·유료 기능·질문 출제는 만 19세 이상만 이용할 수 있어, 이 자녀에게는 제공되지 않습니다.</li>
          <li>동의 후에도 언제든 철회하거나 계정·데이터 삭제를 요청할 수 있습니다. 방법은 <Link href="/privacy" className="underline">개인정보 처리방침</Link>을 확인하세요.</li>
        </ul>
        <p className="mt-2 text-xs text-zinc-500">보호자 이메일 확인만으로는 보호자 신원을 확인할 수 없는 임시 절차입니다.</p>
      </section>

      {sp.error && <p className="text-sm text-red-600" role="alert">{sp.error}</p>}

      <div className="flex flex-wrap gap-3">
        <form action={approveAction.bind(null, token)}>
          <button className="rounded-md bg-zinc-900 px-5 py-2 text-sm text-white dark:bg-zinc-100 dark:text-zinc-900">동의합니다</button>
        </form>
        <form action={rejectAction.bind(null, token)}>
          <button className="rounded-md border border-zinc-400 px-5 py-2 text-sm">동의하지 않습니다</button>
        </form>
      </div>
    </div>
  );
}
