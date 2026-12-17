import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { Badge, Section } from "@/components/ui";
import {
  DECISION_OPTION_LABEL,
  isOverdue,
  narrativeOf,
  parseDecisions,
} from "@/lib/account-review";
import { DOMAINS, DOMAIN_LABEL } from "@/lib/customer-intelligence";

// Importance/priority enums are stored as plain strings in SQLite, so
// Prisma can't sort them "LOW < MEDIUM < HIGH < CRITICAL" on its own —
// alphabetically "CRITICAL" would sort before "HIGH". This map lets us
// sort in JavaScript after fetching instead.
const importanceRank: Record<string, number> = {
  CRITICAL: 0,
  HIGH: 1,
  MEDIUM: 2,
  LOW: 3,
};

const informationTypeLabel: Record<string, string> = {
  FACT: "Fact",
  OBSERVATION: "Observation",
  HYPOTHESIS: "Hypothesis",
  AI_INFERENCE: "AI Inference",
};

export default async function AccountOverviewPage() {
  // This is a single-Account prototype for now, so we just take the first
  // (and currently only) Account — the Account switcher mentioned in
  // docs/ui-principles.md is out of scope until there is a second Account.
  const account = await prisma.account.findFirst({
    include: {
      insights: { orderBy: { observedAt: "desc" }, take: 5 },
      knowledgeGaps: {
        where: { status: { notIn: ["ANSWERED", "CLOSED_UNANSWERABLE"] } },
      },
      goals: {
        include: {
          initiatives: {
            include: {
              opportunities: { include: { qualifications: true } },
            },
          },
        },
      },
      actions: { orderBy: { dueDate: "asc" } },
      reviews: { orderBy: { reviewPeriodEnd: "desc" } },
    },
  });

  if (!account) {
    return (
      <main className="mx-auto flex max-w-3xl flex-1 flex-col items-center justify-center gap-2 p-16 text-center">
        <p className="text-lg font-medium">No Account found.</p>
        <p className="text-ink/70">
          Run{" "}
          <code className="rounded bg-neutral-light px-1.5 py-0.5">
            npm run seed
          </code>{" "}
          to load the demo scenario.
        </p>
      </main>
    );
  }

  const knowledgeGaps = [...account.knowledgeGaps].sort(
    (a, b) => importanceRank[a.importance] - importanceRank[b.importance],
  );

  // Lighter, gap-focused counterpart to the full Domain Status table on the
  // Customer Intelligence Overview (docs/knowledge-gaps.md §12) — just where
  // the open gaps are, not a second copy of domain understanding/freshness.
  const gapCountsByDomain = DOMAINS.map((domain) => ({
    domain,
    count: account.knowledgeGaps.filter((g) => g.domain === domain).length,
  })).filter((row) => row.count > 0);

  const openActions = account.actions.filter(
    (action) => action.status !== "COMPLETED" && action.status !== "CANCELLED",
  );
  const now = new Date();
  const overdueActions = openActions.filter((action) => isOverdue(action, now));

  const opportunities = account.goals.flatMap((goal) =>
    goal.initiatives.flatMap((initiative) => initiative.opportunities),
  );

  // A question is only open while its Review is in progress and undecided.
  // After that, the Decision itself is what the team needs to see.
  const undecidedReview = account.reviews.find(
    (r) => r.status === "IN_REVIEW" && parseDecisions(r.decisions).length === 0,
  );
  const openQuestion = undecidedReview ? narrativeOf(undecidedReview) : null;
  const latestDecision = account.reviews
    .flatMap((r) =>
      parseDecisions(r.decisions).map((d) => ({ ...d, reviewId: r.id })),
    )
    .sort((a, b) => b.decidedAt.localeCompare(a.decidedAt))[0];

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-10 px-6 py-12 sm:px-10">
      <header className="flex flex-col gap-2">
        <span className="inline-block w-fit rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-900 dark:bg-amber-900/30 dark:text-amber-300">
          Synthetic prototype data
        </span>
        <h1 className="text-2xl font-semibold tracking-tight">
          {account.name}
        </h1>
        <p className="max-w-xl text-ink/80">{account.ambition}</p>
        <div className="flex flex-wrap gap-2 pt-1">
          <Badge>Account Manager: {account.accountManager}</Badge>
          {account.strategicStatus && <Badge>{account.strategicStatus}</Badge>}
        </div>
        <div className="mt-1 flex flex-wrap gap-4">
          <Link
            href="/account-plan"
            className="text-sm font-medium text-brand-ink hover:underline"
          >
            View Account Plan →
          </Link>
          <Link
            href="/customer-intelligence"
            className="text-sm font-medium text-brand-ink hover:underline"
          >
            View Customer Intelligence →
          </Link>
          <Link
            href="/account-review"
            className="text-sm font-medium text-brand-ink hover:underline"
          >
            View Account Review →
          </Link>
        </div>
      </header>

      {undecidedReview && openQuestion && (
        <Section title="Decision required">
          <div className="rounded-lg border border-border p-4 ">
            <p className="font-medium">{openQuestion.decisionRequired}</p>
            <p className="mt-2 text-sm text-ink/80">
              What changed: {openQuestion.whatChanged}
            </p>
            <Link
              href={`/account-review/${undecidedReview.id}`}
              className="mt-3 inline-block text-sm font-medium text-brand-ink hover:underline"
            >
              Decide in Account Review →
            </Link>
          </div>
        </Section>
      )}

      {latestDecision && (
        <Section title="Latest Decision">
          <div className="rounded-lg border border-brand-ink p-4">
            <p className="text-xs font-medium text-brand-ink">
              Human Decision: {DECISION_OPTION_LABEL[latestDecision.option]}
            </p>
            <p className="mt-1 font-medium">{latestDecision.text}</p>
            <p className="mt-2 text-sm text-ink/80">
              Approved by {latestDecision.approver} on{" "}
              {new Date(latestDecision.decidedAt).toLocaleDateString()} ·{" "}
              {latestDecision.actionIds.length} resulting Action(s)
            </p>
            <Link
              href={`/account-review/${latestDecision.reviewId}`}
              className="mt-3 inline-block text-sm font-medium text-brand-ink hover:underline"
            >
              Open Account Review →
            </Link>
          </div>
        </Section>
      )}

      <Section title="Recent Insights">
        <ul className="flex flex-col gap-3">
          {account.insights.map((insight) => (
            <li
              key={insight.id}
              className="rounded-lg border border-border p-4 "
            >
              <div className="flex flex-wrap items-center gap-2">
                <Badge>{informationTypeLabel[insight.informationType]}</Badge>
                <Badge>{insight.status.replace("_", " ")}</Badge>
                <span className="text-xs text-ink/70">
                  {insight.observedAt.toLocaleDateString()}
                </span>
              </div>
              <p className="mt-2 font-medium">{insight.title}</p>
              <p className="mt-1 text-sm text-ink/80">{insight.statement}</p>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Important Knowledge Gaps">
        {gapCountsByDomain.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {gapCountsByDomain.map((row) => (
              <Badge key={row.domain}>
                {DOMAIN_LABEL[row.domain]}: {row.count} open
              </Badge>
            ))}
          </div>
        )}
        <ul className="flex flex-col gap-2">
          {knowledgeGaps.map((gap) => (
            <li
              key={gap.id}
              className="flex items-center justify-between gap-3 rounded-lg border border-border p-3 "
            >
              <span>{gap.question}</span>
              <Badge>{gap.importance}</Badge>
            </li>
          ))}
          {knowledgeGaps.length === 0 && (
            <p className="text-sm text-ink/70">No open Knowledge Gaps.</p>
          )}
        </ul>
      </Section>

      <Section title="Goals &amp; Initiatives">
        <ul className="flex flex-col gap-4">
          {account.goals.map((goal) => (
            <li key={goal.id} className="rounded-lg border border-border p-4 ">
              <div className="flex items-center justify-between gap-2">
                <p className="font-medium">{goal.title}</p>
                <Badge>{goal.status}</Badge>
              </div>
              <ul className="mt-3 flex flex-col gap-2 border-l border-border pl-4 ">
                {goal.initiatives.map((initiative) => (
                  <li key={initiative.id}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium">
                        {initiative.title}
                      </span>
                      <Badge>{initiative.status.replace("_", " ")}</Badge>
                    </div>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Actions">
        <div className="flex gap-4 text-sm text-ink/80">
          <span>{openActions.length} open</span>
          <span>{overdueActions.length} overdue</span>
        </div>
        <ul className="flex flex-col gap-2">
          {openActions.map((action) => (
            <li
              key={action.id}
              className="flex items-center justify-between gap-3 rounded-lg border border-border p-3 "
            >
              <span>{action.title}</span>
              <div className="flex items-center gap-2">
                {isOverdue(action, now) && <Badge>Overdue</Badge>}
                <Badge>{action.status.replace("_", " ")}</Badge>
              </div>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Opportunities">
        <ul className="flex flex-col gap-3">
          {opportunities.map((opportunity) => {
            const confirmed = opportunity.qualifications.filter(
              (q) => q.state === "CONFIRMED",
            ).length;
            const total = opportunity.qualifications.length;
            return (
              <li
                key={opportunity.id}
                className="rounded-lg border border-border p-4 "
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="font-medium">{opportunity.title}</p>
                  <Badge>{opportunity.stage}</Badge>
                </div>
                <p className="mt-1 text-sm text-ink/80">
                  {opportunity.customerNeed}
                </p>
                {total > 0 && (
                  <p className="mt-2 text-xs text-ink/70">
                    Qualification: {confirmed} of {total} dimensions confirmed
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      </Section>
    </main>
  );
}
