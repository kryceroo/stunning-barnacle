import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // MVP: 모든 페이지가 쿠키·DB를 읽는 동적 페이지라 cacheComponents 는 끈다 (팀장 결정)
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    const common = [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    ];
    return [
      // 위젯: 언론사 등 외부 사이트 iframe 허용
      { source: "/embed/:path*", headers: [...common, { key: "Content-Security-Policy", value: "frame-ancestors *" }] },
      // 그 외: iframe 금지 (클릭재킹 방지)
      {
        source: "/((?!embed/).*)",
        headers: [...common, { key: "X-Frame-Options", value: "DENY" }, { key: "Content-Security-Policy", value: "frame-ancestors 'none'" }],
      },
    ];
  },
};

export default nextConfig;
