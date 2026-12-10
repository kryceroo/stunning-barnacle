import type { MetadataRoute } from "next";
import { and, desc, eq, isNull, max, ne } from "drizzle-orm";
import { db } from "@/db";
import { aggregateSnapshots, questions } from "@/db/schema";
import { absoluteUrl, questionPath } from "@/lib/seo";

export const dynamic = "force-dynamic";

const STATIC_PATHS: [string, MetadataRoute.Sitemap[number]["changeFrequency"], number][] = [
  ["/", "daily", 1],
  ["/leaderboard", "daily", 0.7],
  ["/dashboard", "daily", 0.7],
  ["/rules", "monthly", 0.5],
  ["/developers", "monthly", 0.5],
  ["/terms", "yearly", 0.3],
  ["/privacy", "yearly", 0.3],
];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const rows = await db
    .select({
      slug: questions.slug, createdAt: questions.createdAt, resolvedAt: questions.resolvedAt,
      lastSnapshot: max(aggregateSnapshots.createdAt),
    })
    .from(questions)
    .leftJoin(aggregateSnapshots, eq(aggregateSnapshots.questionId, questions.id))
    .where(and(ne(questions.status, "draft"), isNull(questions.hiddenAt)))
    .groupBy(questions.id)
    .orderBy(desc(questions.createdAt));

  const latestAll = rows.reduce<Date | undefined>((acc, r) => {
    const t = r.lastSnapshot ?? r.resolvedAt ?? r.createdAt;
    return !acc || t > acc ? t : acc;
  }, undefined);

  const statics = STATIC_PATHS.map(([p, changeFrequency, priority]) => ({
    url: absoluteUrl(p), changeFrequency, priority,
    ...(p === "/" && latestAll ? { lastModified: latestAll } : {}),
  }));
  const qs = rows.map((r) => {
    const times = [r.lastSnapshot, r.resolvedAt, r.createdAt].filter((d): d is Date => !!d);
    return {
      url: absoluteUrl(questionPath(r.slug)),
      lastModified: new Date(Math.max(...times.map((d) => d.getTime()))),
      changeFrequency: r.resolvedAt ? ("monthly" as const) : ("hourly" as const),
      priority: 0.8,
    };
  });
  return [...statics, ...qs];
}
