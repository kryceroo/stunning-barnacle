import type { Metadata } from "next";

import { GUARDIAN } from "@/lib/guardian/constants";
import { GUARDIAN_CONSENT_AGE, MIN_PAID_AGE, MIN_PRIZE_AGE } from "@/lib/policy/age";
import { HOST } from "@/lib/policy/hosting";

export const metadata: Metadata = { title: "이용약관" };

export default function TermsPage() {
  return (
    <article className="prose-sm max-w-3xl space-y-5 text-sm leading-relaxed">
      <div role="note" className="rounded border border-amber-400 bg-amber-50 p-3 text-amber-900 dark:bg-amber-950 dark:text-amber-200">
        MVP 초안입니다. 법무 검토 전이며 정식 서비스 전에 변경될 수 있습니다.
      </div>
      <h1 className="text-2xl font-bold">이용약관</h1>

      <section><h2 className="text-lg font-semibold">제1조 (목적)</h2>
        <p>이 약관은 「국제정세 예측」(이하 &quot;서비스&quot;)의 이용 조건과 운영자·이용자의 권리·의무를 정합니다. 서비스는 국제정세 질문에 대해 확률을 예측하고 그 정확도를 기록·공개하는 무료 웹 서비스입니다.</p></section>

      <section><h2 className="text-lg font-semibold">제2조 (무료 서비스)</h2>
        <ul className="list-disc pl-5">
          <li>서비스 이용에 참가비나 이용료가 없습니다.</li>
          <li>서비스에는 유료로 판매하거나 현금으로 바꿀 수 있는 포인트·재화가 없으며, 이용자 간 양도 기능도 없습니다.</li>
          <li>정확도 점수·XP·리그·배지는 순위와 명예를 위한 기록일 뿐 재산적 가치가 없으며, 돈으로 살 수 없습니다.</li>
          <li>서비스는 무작위로 결정되는 보상을 제공하지 않습니다.</li>
        </ul></section>

      <section><h2 className="text-lg font-semibold">제3조 (계정)</h2>
        <ul className="list-disc pl-5">
          <li>이용자는 1인 1계정만 사용할 수 있습니다. 다계정 운영, 계정 공유·양도는 금지됩니다.</li>
          <li>이용자는 자신의 계정 정보를 안전하게 관리할 책임이 있습니다.</li>
          <li>가입 시 출생연도를 입력해야 하며, 연령 확인 목적으로만 사용하고 공개하지 않습니다. 허위 입력이 확인되면 이용이 제한될 수 있습니다.</li>
          <li>만 {GUARDIAN_CONSENT_AGE}세 미만은 보호자(법정대리인)의 동의 전까지 예측·순위·리그·공개 프로필·출제 기능이 제한되며, 가입일로부터 {GUARDIAN.purgeAfterDays}일 안에 동의가 확인되지 않으면 계정이 파기됩니다. 이메일 링크를 통한 동의 확인은 임시 방식이며 법령상 충분한지는 확인되지 않았습니다. 자세한 절차는 <a className="underline" href="/rules">예측 규칙</a>을 따릅니다.</li>
          <li>유료 회원은 만 {MIN_PAID_AGE}세 이상이며 본인인증을 마친 경우에만 될 수 있습니다. 유료 회원은 편의 기능만 제공받고 순위·경품·질문 출제 자격과 무관합니다.</li>
          <li>운영자는 약관 위반이 확인되면 계정 이용을 제한하거나 점수를 무효 처리할 수 있습니다.</li>
        </ul></section>

      <section><h2 className="text-lg font-semibold">제4조 (이용자 콘텐츠)</h2>
        <p>이용자가 입력한 근거·이의제기·출제 내용에 대한 책임은 작성자에게 있습니다. 법령 위반, 타인 비방, 사행성 표현, 국내 공직선거 관련 선거운동성 내용은 삭제될 수 있습니다. 이용자는 서비스 운영과 통계 공개를 위해 자신의 예측 기록이 닉네임과 함께 공개되는 데 동의합니다.</p></section>

      <section><h2 className="text-lg font-semibold">제5조 (시즌 경품)</h2>
        <p>운영자는 분기별 시즌에 정확도 상위 이용자에게 경품을 제공할 수 있습니다. 경품은 운영자 또는 후원사의 예산으로 마련되며, 무작위 추첨이 아니라 정확도 순위로만 지급합니다. 경품은 만 {MIN_PRIZE_AGE}세 이상이며 경품 수령 단계에서 본인인증을 마친 이용자에게만 지급합니다. XP·리그·스트릭·배지는 경품과 무관한 명예 요소이며 경품은 시즌 정확도(브라이어) 상위자에게만 제공됩니다. 또한 세법에 따른 원천징수가 적용될 수 있습니다. 자세한 내용은 <a className="underline" href="/rules">예측 규칙</a>을 따릅니다.</p></section>

      <section><h2 className="text-lg font-semibold">제5조의2 (이용자 출제)</h2>
        <ul className="list-disc pl-5">
          <li>일정 자격(만 {HOST.minAge}세 이상, 판정 {HOST.minResolved}건 이상, 평균 브라이어 {HOST.maxMeanBrier} 미만, 가입 {HOST.minAccountDays}일 이상, 정상 계정)을 갖춘 이용자는 질문을 제출할 수 있습니다. 출제는 유료 여부와 무관하며 대가를 받지 않습니다.</li>
          <li>제출된 질문은 운영자의 심사·승인 후에만 공개되며, 운영자는 사유를 밝히고 반려하거나 공개 후에도 비공개·삭제할 수 있습니다. 질문의 판정은 항상 운영자가 하며, 출제자는 자신의 질문에 예측할 수 없습니다.</li>
          <li>출제자는 질문 내용(사실관계·타인의 권리 침해 여부 포함)에 대해 책임을 지며, 경품·보상·금전 유도, 외부 링크·연락처, 타인 비방, 국내 공직선거 관련 내용을 포함해서는 안 됩니다.</li>
          <li>타인의 권리를 침해한다는 신고가 접수되면 운영자는 해당 질문을 임시로 비공개할 수 있고(서로 다른 이용자 {HOST.reportAutoHide}명 이상 신고 시 자동), 검토 후 복구하거나 삭제합니다. 출제자는 이의를 제기할 수 있습니다.</li>
          <li>출제자가 받는 XP는 명예 요소이며 재산적 가치가 없습니다.</li>
        </ul></section>

      <section><h2 className="text-lg font-semibold">제6조 (면책)</h2>
        <p>서비스가 제공하는 집계 확률은 이용자 예측의 통계이며 투자·정책 판단의 근거나 사실의 보증이 아닙니다. 운영자는 천재지변, 시스템 장애 등 불가항력으로 인한 서비스 중단에 책임지지 않습니다.</p></section>

      <section><h2 className="text-lg font-semibold">제7조 (약관 변경)</h2>
        <p>약관을 변경할 때는 시행 7일 전에 서비스 내에 공지합니다.</p></section>

      <p className="text-xs text-zinc-500">시행일: 2026-12-09 (초안)</p>
    </article>
  );
}
