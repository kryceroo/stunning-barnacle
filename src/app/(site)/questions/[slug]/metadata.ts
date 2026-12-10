import type { Metadata } from "next";
import { getQuestionBySlug } from "@/lib/questions/queries";
import { getCurrentAggregate } from "@/lib/scoring";
import { SITE_NAME, buildQuestionDescription, questionPath, siteBaseUrl } from "@/lib/seo";

export async function generateQuestionMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const q = await getQuestionBySlug(slug);
  if (!q) return { title: "질문", robots: { index: false, follow: false } };

  const agg = await getCurrentAggregate(q.id);
  const resolved = q.status === "resolved" && q.outcome != null;
  const description = buildQuestionDescription({
    mean: agg?.mean ?? null, forecasterCount: agg?.forecasterCount ?? 0,
    closeAt: q.closeAt, outcome: q.outcome, resolved,
  });
  const path = questionPath(q.slug);
  return {
    title: q.title,
    description,
    metadataBase: new URL(siteBaseUrl()),
    alternates: { canonical: path },
    openGraph: { type: "article", siteName: SITE_NAME, title: q.title, description, url: path, locale: "ko_KR" },
    twitter: { card: "summary_large_image", title: q.title, description },
  };
}
