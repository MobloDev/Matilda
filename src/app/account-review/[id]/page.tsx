// One Account Review (docs/ui-principles.md "Account Review"). Main column:
// the evidence. Right-hand rail: what to decide and what follows from it.
//
// While the Review is open, the evidence is read live from the Account model.
// Once finalised, it comes from the saved snapshot instead.

import Link from "next/link";
import { notFound } from "next/navigation";
import {
  dismissPlanImpact,
  linkInsightToPlan,
} from "@/app/account-plan/actions";
import { ActionForm } from "@/components/action-form";
import {
  Badge,
  DateField,
  FormDisclosure,
  Section,
  SelectField,
  TextAreaField,
  TextField,
} from "@/components/ui";
import {
  DECISION_OPTION_LABEL,
  dimensionLabel,
  narrativeOf,
  parseDecisions,
  parseSummary,
  type ReviewAction,
  type ReviewEvidence,
} from "@/lib/account-review";
import { loadReviewEvidence } from "@/lib/account-review-data";
import { prisma } from "@/lib/prisma";
import {
  discardEdits,
  finaliseReview,
  prepareReview,
  recordDecision,
  regenerateSummary,
  saveNarrative,
  startReview,
} from "../actions";

const card = "rounded-lg border border-border p-4";
const smallButton =
  "rounded border border-border px-2.5 py-1 text-xs font-medium";

// "NEEDS_VALIDATION" → "needs validation"
const readable = dimensionLabel;

function formatDate(value: string | Date) {
  return new Date(value).toLocaleDateString();
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="text-sm text-ink/70">{children}</p>;
}

function ActionList({
  actions,
  overdue,
}: {
  actions: ReviewAction[];
  overdue?: boolean;
}) {
  return (
    <ul className="flex flex-col gap-2">
      {actions.map((action) => (
        <li key={action.id} className="rounded-lg border border-border p-3">
          <p className="text-sm font-medium">{action.title}</p>
          <p className="mt-1 text-xs text-ink/70">
            {action.owner ?? "No owner"} ·{" "}
            <span
              className={overdue ? "text-red-700 dark:text-red-400" : undefined}
            >
              {action.dueDate
                ? `${overdue ? "Overdue since" : "Due"} ${formatDate(action.dueDate)}`
                : "No due date"}
            </span>{" "}
            · {readable(action.status)}
          </p>
        </li>
      ))}
    </ul>
  );
}

export default async function AccountReviewPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const review = await prisma.accountReview.findUnique({
    where: { id },
    include: {
      actions: { orderBy: { dueDate: "asc" } },
      account: {
        include: { reviews: { orderBy: { reviewPeriodEnd: "desc" } } },
      },
    },
  });
  if (!review) notFound();

  const { account } = review;
  const isFinalised = review.status === "FINALISED";
  const evidence: ReviewEvidence =
    isFinalised && review.finalSnapshot
      ? JSON.parse(review.finalSnapshot)
      : await loadReviewEvidence(prisma, review, new Date());

  const generated = parseSummary(review.generatedSummary);
  const narrative = narrativeOf(review);
  const decisions = parseDecisions(review.decisions);
  const otherReviews = account.reviews.filter((r) => r.id !== review.id);
  const hasOpenReview = account.reviews.some((r) => r.status !== "FINALISED");

  // What the recommendation rests on, and what is uncertain about it.
  const qualifications = evidence.opportunities.flatMap(
    (o) => o.qualifications,
  );
  const supporting = qualifications.filter((q) => q.state === "CONFIRMED");
  const uncertain = qualifications.filter(
    (q) => q.state === "MISSING" || q.state === "UNCERTAIN",
  );

  const people = (account.accountTeam ?? account.accountManager)
    .split(",")
    .map((name) => name.trim())
    .filter(Boolean)
    .map((name) => ({ value: name, label: name }));
  const peopleOptions = [{ value: "", label: "Choose…" }, ...people];

  const relatedOptions = [
    { value: "", label: "Nothing specific" },
    ...evidence.opportunities.map((o) => ({
      value: `OPPORTUNITY:${o.id}`,
      label: `Opportunity: ${o.title}`,
    })),
    ...evidence.goals.flatMap((g) => [
      { value: `GOAL:${g.id}`, label: `Goal: ${g.title}` },
      ...g.initiatives.map((i) => ({
        value: `INITIATIVE:${i.id}`,
        label: `Initiative: ${i.title}`,
      })),
    ]),
    ...evidence.deferredInsights.map((i) => ({
      value: `INSIGHT:${i.id}`,
      label: `Insight: ${i.title}`,
    })),
  ];

  // Suggestions already turned into Actions are not offered again. One empty
  // row lets the team add an Action of its own.
  const actionRows = [
    ...(generated?.suggestedActions ?? []).filter(
      (title) => !review.actions.some((a) => a.title === title),
    ),
    "",
  ];

  const reviewIdField = (
    <input type="hidden" name="reviewId" value={review.id} />
  );

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-8 px-6 py-12 sm:px-10">
      <header className="flex flex-col gap-2">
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
          Account Review: {account.name}
        </h1>
        <div className="flex flex-wrap items-center gap-2 text-sm text-ink/70">
          <Badge>{readable(review.status)}</Badge>
          <span>Review date: {formatDate(review.reviewDate)}</span>
          <span>
            · Covers {formatDate(evidence.periodStart)} to{" "}
            {isFinalised ? formatDate(evidence.periodEnd) : "today"}
          </span>
          {review.participants && <span>· {review.participants}</span>}
        </div>
        {isFinalised && review.finalisedAt && (
          <p className="text-sm text-ink">
            Finalised by {review.finalisedBy} on{" "}
            {formatDate(review.finalisedAt)}. The evidence below is frozen as it
            was at that moment.
          </p>
        )}
      </header>

      <div className="grid gap-10 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        {/* --- Main column: evidence --- */}
        <div className="flex min-w-0 flex-col gap-10">
          <Section title="Summary">
            <div className={card}>
              <div className="flex flex-wrap items-center gap-2">
                <Badge>
                  {review.editedSummary
                    ? "Edited by the Account team"
                    : "Prepared by MATILDA"}
                </Badge>
                {!review.editedSummary && (
                  <span className="text-xs text-ink/70">
                    Simulated: prepared text, not a live AI analysis
                  </span>
                )}
              </div>
              {narrative ? (
                <dl className="mt-3 flex flex-col gap-3 text-sm">
                  <div>
                    <dt className="font-medium">What changed</dt>
                    <dd className="text-ink">{narrative.whatChanged}</dd>
                  </div>
                  <div>
                    <dt className="font-medium">What we learned</dt>
                    <dd className="text-ink">{narrative.whatWeLearned}</dd>
                  </div>
                </dl>
              ) : (
                <Empty>No summary has been prepared.</Empty>
              )}
            </div>
            {!isFinalised && (
              <div className="flex flex-wrap items-start gap-2">
                <FormDisclosure label="Edit summary">
                  {/* The key makes React rebuild the fields when the saved text changes. */}
                  <ActionForm
                    key={JSON.stringify(narrative)}
                    action={saveNarrative}
                    submitLabel="Save edits"
                  >
                    {reviewIdField}
                    <TextAreaField
                      name="whatChanged"
                      label="What changed"
                      defaultValue={narrative?.whatChanged}
                      rows={4}
                    />
                    <TextAreaField
                      name="whatWeLearned"
                      label="What we learned"
                      defaultValue={narrative?.whatWeLearned}
                      rows={4}
                    />
                    <TextAreaField
                      name="decisionRequired"
                      label="Decision required"
                      defaultValue={narrative?.decisionRequired}
                      rows={3}
                    />
                  </ActionForm>
                </FormDisclosure>
                <ActionForm
                  action={regenerateSummary}
                  submitLabel="Regenerate from current data"
                >
                  {reviewIdField}
                </ActionForm>
              </div>
            )}
            {review.editedSummary && generated && (
              <details className="text-sm">
                <summary className="cursor-pointer text-brand-ink">
                  Show MATILDA&apos;s version
                </summary>
                <div className="mt-2 flex flex-col gap-2 rounded-lg bg-neutral-light p-4">
                  <p>{generated.whatChanged}</p>
                  <p>{generated.whatWeLearned}</p>
                  <p>{generated.decisionRequired}</p>
                  {!isFinalised && (
                    <ActionForm
                      action={discardEdits}
                      submitLabel="Discard edits and use this version"
                    >
                      {reviewIdField}
                    </ActionForm>
                  )}
                </div>
              </details>
            )}
          </Section>

          <Section title="Insights that changed">
            <ul className="flex flex-col gap-3">
              {evidence.newInsights.map((insight) => (
                <li key={insight.id} className={card}>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge>{readable(insight.informationType)}</Badge>
                    <Badge>{readable(insight.status)}</Badge>
                    {insight.aiGenerated && <Badge>From MATILDA</Badge>}
                    <span className="text-xs text-ink/70">
                      Observed {formatDate(insight.observedAt)} ·{" "}
                      {readable(insight.confidence)} confidence
                    </span>
                  </div>
                  <p className="mt-2 font-medium">{insight.title}</p>
                  <p className="mt-1 text-sm text-ink">{insight.statement}</p>
                  <p className="mt-2 text-xs text-ink/70">
                    Source: {insight.sources.join(", ") || "none recorded"}
                  </p>
                </li>
              ))}
            </ul>
            {evidence.newInsights.length === 0 && (
              <Empty>No Insights changed in this period.</Empty>
            )}
            <Link
              href="/customer-intelligence/insights"
              className="text-sm font-medium text-brand-ink hover:underline"
            >
              Open Customer Intelligence →
            </Link>
          </Section>

          <Section title="Progress">
            {evidence.goals.map((goal) => (
              <div key={goal.id} className={card}>
                <div className="flex items-start justify-between gap-2">
                  <p className="font-medium">{goal.title}</p>
                  <Badge>{readable(goal.status)}</Badge>
                </div>
                {goal.progressAssessment && (
                  <p className="mt-1 text-sm text-ink">
                    {goal.progressAssessment}
                  </p>
                )}
                <ul className="mt-3 flex flex-col gap-2 border-l border-border pl-4 text-sm">
                  {goal.initiatives.map((initiative) => (
                    <li key={initiative.id}>
                      <p className="font-medium">{initiative.title}</p>
                      <p className="text-ink/80">
                        {readable(initiative.status)}
                        {initiative.nextMilestone &&
                          ` · Next: ${initiative.nextMilestone}`}
                      </p>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
            <h3 className="text-sm font-medium">Completed in this period</h3>
            <ul className="flex flex-col gap-2">
              {evidence.completedActions.map((action) => (
                <li
                  key={action.id}
                  className="rounded-lg border border-border p-3 text-sm"
                >
                  <p className="font-medium">{action.title}</p>
                  <p className="mt-1 text-ink">
                    Outcome: {action.outcome ?? "not recorded"}
                  </p>
                  <p className="mt-1 text-xs text-ink/70">
                    {action.owner ?? "No owner"} ·{" "}
                    {formatDate(action.completedAt)}
                  </p>
                </li>
              ))}
            </ul>
            {evidence.completedActions.length === 0 && (
              <Empty>No Actions were completed in this period.</Empty>
            )}
            {evidence.answeredGaps.map((gap) => (
              <p key={gap.id} className="text-sm">
                Answered: {gap.question} {gap.resolution}
              </p>
            ))}
          </Section>

          <Section title="Overdue Actions">
            <ActionList actions={evidence.overdueActions} overdue />
            {evidence.overdueActions.length === 0 && (
              <Empty>No committed Actions are overdue.</Empty>
            )}
          </Section>

          <Section title="Risks">
            <ul className="flex flex-col gap-3">
              {evidence.risks.map((risk) => (
                <li key={risk.id} className={card}>
                  <p className="text-sm font-medium">{risk.description}</p>
                  <p className="mt-1 text-xs text-ink/70">
                    Impact {readable(risk.impact)} · Likelihood{" "}
                    {readable(risk.likelihood)} · {risk.owner}
                  </p>
                  {risk.mitigation && (
                    <p className="mt-2 text-sm text-ink">
                      Mitigation: {risk.mitigation}
                    </p>
                  )}
                </li>
              ))}
            </ul>
            {evidence.risks.length === 0 && <Empty>No Risks recorded.</Empty>}
          </Section>

          <Section title="Important Knowledge Gaps">
            <ul className="flex flex-col gap-3">
              {evidence.gaps.map((gap) => (
                <li key={gap.id} className={card}>
                  <div className="flex flex-wrap gap-2">
                    <Badge>{readable(gap.importance)}</Badge>
                    {!gap.accepted && (
                      <Badge>Suggested by MATILDA, not yet accepted</Badge>
                    )}
                  </div>
                  <p className="mt-2 text-sm font-medium">{gap.question}</p>
                  {gap.whyItMatters && (
                    <p className="mt-1 text-sm text-ink">{gap.whyItMatters}</p>
                  )}
                  {gap.affects.length > 0 && (
                    <p className="mt-2 text-xs text-ink/70">
                      Affects {gap.affects.join("; ")}
                    </p>
                  )}
                </li>
              ))}
            </ul>
            {evidence.gaps.length === 0 && (
              <Empty>No high or critical Knowledge Gaps are open.</Empty>
            )}
          </Section>

          <Section title="Opportunity qualification">
            <p className="text-xs text-ink/70">
              Shows the{" "}
              {isFinalised ? "state at finalisation" : "current state"}. MATILDA
              does not yet record how qualification changed over time.
            </p>
            {evidence.opportunities.map((opportunity) => (
              <div key={opportunity.id} className={card}>
                <div className="flex items-start justify-between gap-2">
                  <p className="font-medium">{opportunity.title}</p>
                  <Badge>{readable(opportunity.stage)}</Badge>
                </div>
                <p className="mt-1 text-sm text-ink">
                  {opportunity.customerNeed}
                </p>
                <ul className="mt-3 flex flex-col gap-1.5 text-sm">
                  {opportunity.qualifications.map((q) => (
                    <li key={q.dimension} className="flex gap-3">
                      <span className="w-24 shrink-0 text-xs font-medium leading-5">
                        {readable(q.state)}
                      </span>
                      <span>
                        <span className="capitalize">
                          {readable(q.dimension)}
                        </span>
                        {q.note && (
                          <span className="text-ink/70">: {q.note}</span>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
            {evidence.opportunities.length === 0 && (
              <Empty>No open Opportunities.</Empty>
            )}
          </Section>

          <Section title="Next Actions">
            <ActionList actions={evidence.nextActions} />
            {evidence.nextActions.length === 0 && (
              <Empty>No upcoming Actions.</Empty>
            )}
          </Section>
        </div>

        {/* --- Decision rail --- */}
        <div className="flex min-w-0 flex-col gap-8">
          <Section title="Decision required">
            <p className="font-medium text-ink-strong">
              {narrative?.decisionRequired ?? "No decision topic prepared."}
            </p>
            {generated && (
              <div className="rounded-lg bg-brand-tint p-4 text-sm">
                <p className="text-xs font-medium text-brand-ink">
                  MATILDA recommends:{" "}
                  {DECISION_OPTION_LABEL[generated.recommendation.option]}
                </p>
                <p className="mt-1 font-medium">
                  {generated.recommendation.what}
                </p>
                <p className="mt-2">Why: {generated.recommendation.why}</p>
                <details className="mt-2">
                  <summary className="cursor-pointer">
                    Evidence ({supporting.length} confirmed)
                  </summary>
                  <ul className="mt-1 list-disc pl-5">
                    {supporting.map((q, index) => (
                      <li key={index}>{q.note ?? readable(q.dimension)}</li>
                    ))}
                  </ul>
                </details>
                <details className="mt-2" open>
                  <summary className="cursor-pointer">
                    Missing or uncertain ({uncertain.length})
                  </summary>
                  <ul className="mt-1 list-disc pl-5">
                    {uncertain.map((q, index) => (
                      <li key={index}>
                        <span className="capitalize">
                          {readable(q.dimension)}
                        </span>
                        {q.note && `: ${q.note}`}
                      </li>
                    ))}
                  </ul>
                </details>
              </div>
            )}
          </Section>

          {evidence.deferredInsights.length > 0 && (
            <Section title="Deferred from the Account Plan">
              {evidence.deferredInsights.map((insight) => (
                <div key={insight.id} className={card}>
                  <p className="text-sm font-medium">{insight.title}</p>
                  <p className="mt-1 text-sm text-ink">{insight.statement}</p>
                  {insight.soWhat && (
                    <p className="mt-2 text-xs text-ink/70">
                      Why it matters: {insight.soWhat}
                    </p>
                  )}
                  {!insight.awaitingPlanDecision && (
                    <p className="mt-2 text-xs">Plan impact handled.</p>
                  )}
                  {insight.awaitingPlanDecision &&
                    review.status === "IN_REVIEW" && (
                      <div className="mt-3 flex flex-col gap-2">
                        <form action={linkInsightToPlan} className="flex gap-2">
                          <input
                            type="hidden"
                            name="insightId"
                            value={insight.id}
                          />
                          <select
                            name="target"
                            required
                            aria-label="Goal or Initiative to link to"
                            className="min-w-0 flex-1 rounded border border-border bg-transparent px-2 py-1 text-xs"
                          >
                            <option value="">Link to…</option>
                            {relatedOptions
                              .filter((o) =>
                                /^(GOAL|INITIATIVE):/.test(o.value),
                              )
                              .map((o) => (
                                <option key={o.value} value={o.value}>
                                  {o.label}
                                </option>
                              ))}
                          </select>
                          <button type="submit" className={smallButton}>
                            Accept &amp; Link
                          </button>
                        </form>
                        <form action={dismissPlanImpact}>
                          <input
                            type="hidden"
                            name="insightId"
                            value={insight.id}
                          />
                          <button type="submit" className={smallButton}>
                            Dismiss: no plan change
                          </button>
                        </form>
                      </div>
                    )}
                </div>
              ))}
            </Section>
          )}

          <Section title="Decisions">
            {decisions.map((decision) => (
              <div
                key={decision.id}
                className="rounded-lg border border-brand-ink p-4 text-sm"
              >
                <p className="text-xs font-medium text-brand-ink">
                  Human Decision: {DECISION_OPTION_LABEL[decision.option]}
                </p>
                <p className="mt-1 font-medium text-ink-strong">
                  {decision.text}
                </p>
                <p className="mt-2 text-ink">Rationale: {decision.rationale}</p>
                <p className="mt-2 text-xs text-ink/70">
                  Approved by {decision.approver} on{" "}
                  {formatDate(decision.decidedAt)}
                  {decision.relatedTo &&
                    ` · About: ${decision.relatedTo.title}`}
                </p>
              </div>
            ))}
            {decisions.length === 0 && <Empty>No Decision recorded yet.</Empty>}

            {review.actions.length > 0 && (
              <>
                <h3 className="text-sm font-medium">
                  Resulting Actions (status today)
                </h3>
                <ActionList
                  actions={review.actions.map((a) => ({
                    ...a,
                    dueDate: a.dueDate?.toISOString() ?? null,
                  }))}
                />
              </>
            )}

            {review.status === "DRAFT" && (
              <ActionForm
                action={startReview}
                submitLabel="Start Review"
                primary
              >
                {reviewIdField}
                <Empty>
                  This is a draft. Start the Review to record Decisions.
                </Empty>
              </ActionForm>
            )}

            {review.status === "IN_REVIEW" && (
              <details
                // A new key after each Decision closes and clears the form.
                key={decisions.length}
                open={decisions.length === 0}
                className={card}
              >
                <summary className="cursor-pointer text-sm font-medium">
                  {decisions.length === 0
                    ? "Record Decision"
                    : "Record another Decision"}
                </summary>
                <div className="mt-4">
                  <ActionForm
                    action={recordDecision}
                    submitLabel="Record Decision and create Actions"
                    primary
                  >
                    {reviewIdField}
                    <input
                      type="hidden"
                      name="actionRows"
                      value={actionRows.length}
                    />
                    <fieldset className="flex flex-wrap gap-4 text-sm">
                      <legend className="mb-1 text-xs text-ink/70">
                        Decision option
                      </legend>
                      {Object.entries(DECISION_OPTION_LABEL).map(
                        ([value, label]) => (
                          <label
                            key={value}
                            className="flex items-center gap-1.5"
                          >
                            <input type="radio" name="option" value={value} />
                            {label}
                          </label>
                        ),
                      )}
                    </fieldset>
                    <TextAreaField
                      name="text"
                      label="What was decided"
                      rows={3}
                    />
                    <TextAreaField
                      name="rationale"
                      label="Rationale"
                      rows={2}
                    />
                    <SelectField
                      name="approver"
                      label="Approved by"
                      options={peopleOptions}
                    />
                    <SelectField
                      name="relatedTo"
                      label="What it concerns"
                      options={relatedOptions}
                    />
                    <fieldset className="flex flex-col gap-3">
                      <legend className="mb-2 text-xs text-ink/70">
                        Resulting Actions. Tick the ones you commit to. MATILDA
                        suggested the wording; you set the owner and date.
                      </legend>
                      {actionRows.map((title, row) => (
                        <div
                          key={title || "own"}
                          className="flex flex-col gap-2 border-t border-border pt-3"
                        >
                          <label className="flex items-center gap-2 text-xs font-medium">
                            <input
                              type="checkbox"
                              name={`action-${row}-include`}
                            />
                            {title
                              ? `Create Action ${row + 1}`
                              : "Add your own"}
                          </label>
                          <TextField
                            name={`action-${row}-title`}
                            label="Action"
                            defaultValue={title}
                          />
                          <div className="flex flex-wrap gap-2">
                            <SelectField
                              name={`action-${row}-owner`}
                              label="Owner"
                              options={peopleOptions}
                            />
                            <DateField
                              name={`action-${row}-due`}
                              label="Due date"
                            />
                          </div>
                        </div>
                      ))}
                    </fieldset>
                  </ActionForm>
                </div>
              </details>
            )}
          </Section>

          {review.status === "IN_REVIEW" && (
            <Section title="Finalise">
              <p className="text-sm text-ink">
                Finalising confirms the human Decisions above and freezes the
                evidence. It cannot be undone. Actions stay editable in the
                Account Plan.
              </p>
              <ActionForm action={finaliseReview} submitLabel="Finalise Review">
                {reviewIdField}
                <SelectField
                  name="finalisedBy"
                  label="Finalised by"
                  options={peopleOptions}
                />
                <DateField
                  name="reviewDueAt"
                  label="Next review due"
                  defaultValue={account.reviewDueAt}
                />
              </ActionForm>
            </Section>
          )}

          {!hasOpenReview && (
            <Section title="Next Review">
              <ActionForm
                action={prepareReview}
                submitLabel="Prepare next Account Review"
              >
                <input type="hidden" name="accountId" value={account.id} />
                <Empty>
                  Starts where the last Review ended. The Account Plan can then
                  defer changes to it.
                </Empty>
              </ActionForm>
            </Section>
          )}

          {otherReviews.length > 0 && (
            <Section title="Other Reviews">
              <ul className="flex flex-col gap-1 text-sm">
                {otherReviews.map((other) => (
                  <li key={other.id}>
                    <Link
                      href={`/account-review/${other.id}`}
                      className="font-medium text-brand-ink hover:underline"
                    >
                      {formatDate(other.reviewDate)} ({readable(other.status)})
                    </Link>
                  </li>
                ))}
              </ul>
            </Section>
          )}
        </div>
      </div>
    </main>
  );
}
