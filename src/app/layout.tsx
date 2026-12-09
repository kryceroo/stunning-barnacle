import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "국제정세 예측", template: "%s · 국제정세 예측" },
  description: "국제정세 질문에 확률로 예측하고 정확도로 겨루는 무료 예측 플랫폼",
};

/** 루트 레이아웃: 헤더 없음. 사이트 헤더는 (site)/layout.tsx, 위젯은 /embed 가 따로 씀 */
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
