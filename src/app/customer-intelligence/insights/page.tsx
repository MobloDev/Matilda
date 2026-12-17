import { prisma } from "@/lib/prisma";
import { Badge, Section, Tabs } from "@/components/ui";
import { CI_TABS, DOMAINS, DOMAIN_LABEL } from "@/lib/customer-intelligence";
import {
  acceptInsight,
  editAndAcceptInsight,
  rejectInsight,
  runAgent,
} from "../actions";

const INFORMATION_TYPE_LABEL: Record<string, string> = {
  FACT: "Fact",
  OBSERVATION: "Observation",
  HYPOTHESIS: "Hypothesis",
  AI_INFERENCE: "AI Inference",
};

const STATUS_LABEL: Record<string, string> = {
  NEEDS_VALIDATION: "Needs Validation",
  VALIDATED: "Validated",
  DISPUTED: "Disputed",
  SUPERSEDED: "Superseded",
  REJECTED: "Rejected",
};

const GAP_STATUS_LABEL: Record<string, string> = {
  OPEN: "Open",
  INVESTIGATING: "Investigating",
  ANSWERED: "Answered",
  CLOSED_UNANSWERABLE: "Closed (unanswerable)",
};

const GAP_IMPORTANCE_RANK: Record<string, number> = {
  CRITICAL: 0,
  HIGH: 1,
  MEDIUM: 2,
  LOW: 3,
};

const GAP_CREATION_TYPE_LABEL: Record<string, string> = {
  HUMAN_MANUAL: "Added manually",
  HUMAN_CONTEXTUAL: "Added in context",
  MATILDA_SUGGESTED: "Suggested by MATILDA",
  ACCOUNT_REVIEW: "From an Account Review",
};

// Plain <select>s in a GET <form> — filtering is just a URL search param
// read server-side, so no client-side state is needed for this.
function FilterSelect({
  name,
  label,
  value,
  options,
}: {
  name: string;
  label: string;
  value: string;
  options: { value: string; label: string }[];
}) {
  return (
    <label className="flex flex-col gap-1 text-xs text-ink/70">
      {label}
      <select
        name={name}
        defaultValue={value}
        className="rounded border border-border bg-transparent px-2 py-1 text-sm text-ink-strong"
      >
        <option value="">All</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export default async function CustomerIntelligenceInsightsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const params = await searchParams;
  const domain = params.domain ?? "";
  const type = params.type ?? "";
  const status = params.status ?? "";
  const importance = params.importance ?? "";
  const origin = params.origin ?? "";
  const ranAgent = params.ranAgent;

  const account = await prisma.account.findFirst({
    include: {
      insights: {
        where: {
          ...(domain && { domain: domain as never }),
          ...(type && { informationType: type as never }),
          ...(status && { status: status as never }),
          ...(importance && { importance: importance as never }),
          ...(origin && { originType: origin as never }),
        },
        include: { sourceLinks: { include: { source: true } } },
        orderBy: { observedAt: "desc" },
      },
      knowledgeGaps: {
        include: {
          relatedInsight: true,
          answeredByInsight: true,
          goalLinks: { include: { goal: true } },
          initiativeLinks: { include: { initiative: true } },
          relationshipLinks: { include: { relationship: true } },
          opportunityLinks: { include: { opportunity: true } },
          reviewLinks: { include: { review: true } },
          actionLinks: { include: { action: true } },
        },
      },
    },
  });

  if (!account) {
    return (
      <p className="text-sm text-ink/70">
        No Account found. Run <code>npm run seed</code> to load the demo
        scenario.
      </p>
    );
  }

  const grouped = DOMAINS.map((d) => ({
    domain: d,
    insights: account.insights.filter((i) => i.domain === d),
  })).filter((group) => group.insights.length > 0);

  const gaps = [...account.knowledgeGaps].sort(
    (a, b) => GAP_IMPORTANCE_RANK[a.importance] - GAP_IMPORTANCE_RANK[b.importance],
  );
  const highImportanceGapsWithoutOwner = gaps.filter(
    (g) =>
      (g.importance === "HIGH" || g.importance === "CRITICAL") &&
      !g.owner &&
      (g.status === "OPEN" || g.status === "INVESTIGATING"),
  );

  return (
    <div className="flex flex-col gap-6">
      <Tabs tabs={CI_TABS} active="/customer-intelligence/insights" />

      <div className="flex items-center justify-between gap-3">
        {ranAgent ? (
          <p className="text-sm text-ink/80">{ranAgent}</p>
        ) : (
          <span />
        )}
        <form action={runAgent}>
          <button
            type="submit"
            className="rounded border border-border px-3 py-1.5 text-sm font-medium "
          >
            Run agent
          </button>
        </form>
      </div>

      <form className="flex flex-wrap gap-3" method="get">
        <FilterSelect
          name="domain"
          label="Domain"
          value={domain}
          options={DOMAINS.map((d) => ({ value: d, label: DOMAIN_LABEL[d] }))}
        />
        <FilterSelect
          name="type"
          label="Type"
          value={type}
          options={Object.entries(INFORMATION_TYPE_LABEL).map(
            ([value, label]) => ({
              value,
              label,
            }),
          )}
        />
        <FilterSelect
          name="status"
          label="Status"
          value={status}
          options={Object.entries(STATUS_LABEL).map(([value, label]) => ({
            value,
            label,
          }))}
        />
        <FilterSelect
          name="importance"
          label="Importance"
          value={importance}
          options={["CRITICAL", "HIGH", "MEDIUM", "LOW"].map((value) => ({
            value,
            label: value,
          }))}
        />
        <FilterSelect
          name="origin"
          label="Origin"
          value={origin}
          options={[
            { value: "HUMAN", label: "User" },
            { value: "MATILDA_SUGGESTION", label: "Agent" },
          ]}
        />
        <button
          type="submit"
          className="self-end rounded border border-border px-3 py-1 text-sm "
        >
          Apply
        </button>
        <a
          href="/customer-intelligence/insights"
          className="self-end text-sm text-ink/70 hover:underline"
        >
          Clear
        </a>
      </form>

      {grouped.map((group) => (
        <Section key={group.domain} title={DOMAIN_LABEL[group.domain]}>
          <ul className="flex flex-col gap-3">
            {group.insights.map((insight) => (
              <li
                key={insight.id}
                className="rounded-lg border border-border p-4 "
              >
                <div className="flex flex-wrap items-center gap-2">
                  <Badge>
                    {INFORMATION_TYPE_LABEL[insight.informationType]}
                  </Badge>
                  <Badge>{STATUS_LABEL[insight.status]}</Badge>
                  <Badge>{insight.importance}</Badge>
                  <Badge>{insight.confidence} confidence</Badge>
                  {insight.originType === "MATILDA_SUGGESTION" && (
                    <Badge>Suggested by MATILDA</Badge>
                  )}
                  <span className="text-xs text-ink/70">
                    {insight.observedAt.toLocaleDateString()}
                  </span>
                </div>
                <p className="mt-2 font-medium">{insight.title}</p>
                <p className="mt-1 text-sm text-ink/80">{insight.statement}</p>
                {insight.soWhat && (
                  <p className="mt-1 text-xs text-ink/70">
                    So what for NOVA: {insight.soWhat}
                  </p>
                )}
                <p className="mt-2 text-xs text-ink/70">
                  {insight.sourceLinks.length} source(s):{" "}
                  {insight.sourceLinks
                    .map((link) => link.source.title)
                    .join(", ") || "none"}
                </p>
                {insight.status === "NEEDS_VALIDATION" && (
                  <div className="mt-3 flex flex-col gap-2 border-t border-border/40 pt-3 ">
                    <div className="flex flex-wrap items-center gap-2">
                      <form action={acceptInsight}>
                        <input
                          type="hidden"
                          name="insightId"
                          value={insight.id}
                        />
                        <button
                          type="submit"
                          className="rounded border border-border px-2.5 py-1 text-xs font-medium "
                        >
                          Accept
                        </button>
                      </form>
                      <details className="text-xs">
                        <summary className="cursor-pointer rounded border border-border px-2.5 py-1 font-medium ">
                          Edit &amp; Accept
                        </summary>
                        <form
                          action={editAndAcceptInsight}
                          className="mt-2 flex flex-col gap-2"
                        >
                          <input
                            type="hidden"
                            name="insightId"
                            value={insight.id}
                          />
                          <textarea
                            name="statement"
                            defaultValue={insight.statement}
                            rows={2}
                            className="w-full rounded border border-border bg-transparent p-2 text-xs "
                          />
                          <button
                            type="submit"
                            className="w-fit rounded border border-border px-2.5 py-1 font-medium "
                          >
                            Save &amp; Accept
                          </button>
                        </form>
                      </details>
                      <details className="text-xs">
                        <summary className="cursor-pointer rounded border border-border px-2.5 py-1 font-medium text-red-700 dark:text-red-400">
                          Reject
                        </summary>
                        <form
                          action={rejectInsight}
                          className="mt-2 flex flex-col gap-2"
                        >
                          <input
                            type="hidden"
                            name="insightId"
                            value={insight.id}
                          />
                          <textarea
                            name="reason"
                            placeholder="Why reject this suggestion? (required)"
                            rows={2}
                            className="w-full rounded border border-border bg-transparent p-2 text-xs "
                          />
                          <button
                            type="submit"
                            className="w-fit rounded border border-border px-2.5 py-1 font-medium "
                          >
                            Confirm reject
                          </button>
                        </form>
                      </details>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </Section>
      ))}
      {grouped.length === 0 && (
        <p className="text-sm text-ink/70">No Insights match these filters.</p>
      )}

      {/* Knowledge Gaps: a view on the same underlying uncertainty as the
          Insights above, so it lives here rather than as a separate page
          (docs/customer-intelligence.md §5.1). */}
      {highImportanceGapsWithoutOwner.length > 0 && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-300">
          {highImportanceGapsWithoutOwner.length} high-importance Knowledge
          Gap(s) have no owner.
        </div>
      )}

      <Section title={`${gaps.length} Knowledge Gaps`}>
        <ul className="flex flex-col gap-3">
          {gaps.map((gap) => {
            const relatedTo = [
              ...gap.goalLinks.map((l) => `Goal: ${l.goal.title}`),
              ...gap.initiativeLinks.map(
                (l) => `Initiative: ${l.initiative.title}`,
              ),
              ...gap.relationshipLinks.map(
                (l) => `Relationship: ${l.relationship.contactName}`,
              ),
              ...gap.opportunityLinks.map(
                (l) => `Opportunity: ${l.opportunity.title}`,
              ),
              ...gap.reviewLinks.map(
                (l) => `Review: ${l.review.reviewDate.toLocaleDateString()}`,
              ),
              ...gap.actionLinks.map((l) => `Action: ${l.action.title}`),
            ];
            return (
              <li key={gap.id} className="rounded-lg border border-border p-4 ">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge>{DOMAIN_LABEL[gap.domain]}</Badge>
                  <Badge>{gap.importance}</Badge>
                  <Badge>{GAP_STATUS_LABEL[gap.status]}</Badge>
                  <Badge>{GAP_CREATION_TYPE_LABEL[gap.creationType]}</Badge>
                  {gap.creationType === "MATILDA_SUGGESTED" &&
                    !gap.accepted && <Badge>Awaiting acceptance</Badge>}
                  {!gap.owner &&
                    (gap.importance === "HIGH" ||
                      gap.importance === "CRITICAL") && (
                      <Badge>⚠ No owner</Badge>
                    )}
                </div>
                <p className="mt-2 font-medium">{gap.question}</p>
                {gap.whyItMatters && (
                  <p className="mt-1 text-sm text-ink/80">{gap.whyItMatters}</p>
                )}
                <p className="mt-2 text-xs text-ink/70">
                  {gap.owner ? `Owner: ${gap.owner}` : "No owner assigned"}
                  {gap.targetDate &&
                    ` · Due ${gap.targetDate.toLocaleDateString()}`}
                  {gap.relatedInsight &&
                    ` · About: ${gap.relatedInsight.title}`}
                  {gap.answeredByInsight &&
                    ` · Answered by: ${gap.answeredByInsight.title}`}
                </p>
                {relatedTo.length > 0 && (
                  <p className="mt-1 text-xs text-ink/70">
                    Related to: {relatedTo.join(", ")}
                  </p>
                )}
              </li>
            );
          })}
          {gaps.length === 0 && (
            <p className="text-sm text-ink/70">No Knowledge Gaps.</p>
          )}
        </ul>
      </Section>
    </div>
  );
}
