import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui";

// The Intelligence Brief lives here, not on a page, so it's visible no
// matter which Customer Intelligence sub-page a KAM is on — a brief is a
// constant, not something you navigate away from (docs/customer-intelligence.md
// "Intelligence Brief"). Each sub-page still renders its own <Tabs>, placing
// the brief between the title and the tab navigation, as requested.
export default async function CustomerIntelligenceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const account = await prisma.account.findFirst({
    include: {
      briefs: {
        orderBy: { generatedAt: "desc" },
        take: 1,
        include: { insightLinks: { include: { insight: true } } },
      },
    },
  });
  const brief = account?.briefs[0];

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-6 py-12 sm:px-10">
      <div className="flex flex-col gap-2">
        <Link
          href="/"
          className="text-sm font-medium text-brand-ink hover:underline"
        >
          ← Back to Account Overview
        </Link>
        <span className="mt-2 inline-block w-fit rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-900 dark:bg-amber-900/30 dark:text-amber-300">
          Synthetic prototype data
        </span>
        <h1 className="text-2xl font-semibold tracking-tight">
          Customer Intelligence
        </h1>
      </div>

      {brief && (
        <div className="rounded-lg border border-border p-4 ">
          <div className="mb-2 flex items-center justify-between">
            <Badge>AI Inference</Badge>
            <span className="text-xs text-ink/70">
              Generated {brief.generatedAt.toLocaleDateString()}
            </span>
          </div>
          <p className="text-ink">{brief.text}</p>
          <p className="mt-2 text-xs text-ink/70">
            Based on:{" "}
            {brief.insightLinks.map((link) => link.insight.title).join(", ")}
          </p>
          <button
            disabled
            title="Regenerating the brief is part of a later, interactive phase"
            className="mt-3 rounded border border-border px-2.5 py-1 text-xs text-ink/50 "
          >
            Regenerate (coming soon)
          </button>
        </div>
      )}

      {children}
    </main>
  );
}
