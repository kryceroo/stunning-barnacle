import type { Metadata } from "next";

import { MIN_SIGNUP_AGE } from "@/lib/policy/age";

export const metadata: Metadata = { title: "개인정보 처리방침" };

export default function PrivacyPage() {
  return (
    <article className="max-w-3xl space-y-5 text-sm leading-relaxed">
      <div role="note" className="rounded border border-amber-400 bg-amber-50 p-3 text-amber-900 dark:bg-amber-950 dark:text-amber-200">
        MVP 초안입니다. 법무 검토 전이며 정식 서비스 전에 변경될 수 있습니다.
      </div>
      <h1 className="text-2xl font-bold">개인정보 처리방침</h1>

      <section><h2 className="text-lg font-semibold">1. 수집 항목과 목적</h2>
        <table className="w-full text-left">
          <thead className="text-xs text-zinc-500"><tr><th className="py-1 font-normal">항목</th><th className="font-normal">목적</th><th className="font-normal">시점</th></tr></thead>
          <tbody>
            <tr className="border-t border-zinc-200 dark:border-zinc-800"><td className="py-1">이메일, 비밀번호(단방향 암호화), 닉네임</td><td>회원 식별·로그인</td><td>가입 시</td></tr>
            <tr className="border-t border-zinc-200 dark:border-zinc-800"><td className="py-1">출생연도(자가 입력)</td><td>연령 확인(가입 연령 제한·유료 회원·경품 자격 판단). 다른 이용자에게 공개하지 않음</td><td>가입 시</td></tr>
            <tr className="border-t border-zinc-200 dark:border-zinc-800"><td className="py-1">접속 IP, 브라우저 정보</td><td>보안·다계정 등 부정 이용 방지</td><td>가입·로그인 시</td></tr>
            <tr className="border-t border-zinc-200 dark:border-zinc-800"><td className="py-1">예측 기록, 근거 문구, 이의제기</td><td>점수 계산·순위·리그·XP·배지 산정, 통계</td><td>이용 중</td></tr>
            <tr className="border-t border-zinc-200 dark:border-zinc-800"><td className="py-1">본인확인 결과(연계정보의 해시값만 저장)</td><td>경품 지급, 1인 1계정 확인</td><td>경품 수령 단계에서만</td></tr>
          </tbody>
        </table>
        <p className="mt-2">본인인증은 경품 수령 단계에서만 요구하며, 인증 원문(연계정보)은 저장하지 않습니다.</p></section>

      <section><h2 className="text-lg font-semibold">2. 공개되는 정보</h2>
        <p>출생연도는 공개하지 않습니다. 닉네임, 예측 점수, 순위, 리그·레벨·배지는 다른 이용자에게 공개됩니다. 공개 API·위젯은 질문별 집계 통계만 제공하며 이메일·계정 식별자 등 개인정보를 포함하지 않습니다.</p></section>

      <section><h2 className="text-lg font-semibold">만 14세 미만 아동</h2>
        <p>만 {MIN_SIGNUP_AGE}세 미만 아동의 개인정보는 법정대리인의 동의가 필요합니다. 동의 절차를 준비 중이므로 현재는 만 {MIN_SIGNUP_AGE}세 미만의 가입을 받지 않습니다. 출생연도만으로는 생일을 알 수 없어 보수적으로 연령을 판단합니다.</p></section>

      <section><h2 className="text-lg font-semibold">3. 보유 기간</h2>
        <ul className="list-disc pl-5">
          <li>회원 정보: 탈퇴 시까지 (탈퇴 시 지체 없이 삭제, 예측 기록은 익명화하여 통계에만 사용)</li>
          <li>접속 기록: 3개월</li>
          <li>경품 지급·원천징수 관련 기록: 관련 법령이 정한 기간(예: 국세 관련 5년)</li>
        </ul></section>

      <section><h2 className="text-lg font-semibold">4. 제3자 제공·위탁</h2>
        <p>법령에 근거가 있는 경우를 제외하고 개인정보를 제3자에게 제공하지 않습니다. 호스팅·데이터베이스 운영(예: Supabase 등 클라우드)을 위탁할 수 있으며, 위탁 시 수탁자와 업무를 이 방침에 공개합니다.</p></section>

      <section><h2 className="text-lg font-semibold">5. 이용자의 권리</h2>
        <p>이용자는 언제든지 자신의 개인정보를 열람·정정·삭제하거나 처리 정지를 요구할 수 있습니다. 문의는 서비스 내 문의 채널(준비 중)로 접수합니다.</p></section>

      <section><h2 className="text-lg font-semibold">6. 쿠키</h2>
        <p>로그인 유지를 위한 세션 쿠키만 사용하며 광고·추적용 쿠키는 사용하지 않습니다.</p></section>

      <section><h2 className="text-lg font-semibold">7. 안전성 확보 조치</h2>
        <p>비밀번호 단방향 암호화, 세션 토큰 해시 저장, 접근 권한 최소화를 적용합니다.</p></section>

      <p className="text-xs text-zinc-500">시행일: 2026-12-09 (초안) · 개인정보 보호책임자: 지정 예정</p>
    </article>
  );
}
