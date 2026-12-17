// Loads the evidence an Account Review shows. Used both for the live page and,
// once, to write the snapshot when a Review is finalised.

import type { Prisma, PrismaClient } from "@prisma/client";
import {
  effectivePeriodEnd,
  isInPeriod,
  isInsightChange,
  isOverdue,
  type ReviewAction,
  type ReviewEvidence,
} from "./account-review";

const levelRank: Record<string, number> = {
  CRITICAL: 0,
  HIGH: 1,
  MEDIUM: 2,
  LOW: 3,
};

// Accepts either the normal client or a transaction, so finalising can read
// the evidence and save it in one all-or-nothing step.
export async function loadReviewEvidence(
  db: PrismaClient | Prisma.TransactionClient,
  review: {
    id: string;
    accountId: string;
    status: string;
    reviewPeriodStart: Date;
    reviewPeriodEnd: Date;
  },
  now: Date,
): Promise<ReviewEvidence> {
  const start = review.reviewPeriodStart;
  const end = effectivePeriodEnd(review, now);

  const account = await db.account.findUniqueOrThrow({
    where: { id: review.accountId },
    include: {
      insights: {
        where: { status: { notIn: ["REJECTED", "SUPERSEDED"] } },
        orderBy: { observedAt: "desc" },
        include: { sourceLinks: { include: { source: true } } },
      },
      actions: { orderBy: { dueDate: "asc" } },
      knowledgeGaps: {
        include: {
          goalLinks: { include: { goal: true } },
          initiativeLinks: { include: { initiative: true } },
          opportunityLinks: { include: { opportunity: true } },
        },
      },
      goals: {
        where: { status: { not: "STOPPED" } },
        include: { initiatives: { where: { status: { not: "STOPPED" } } } },
      },
      risks: true,
      opportunities: {
        where: { stage: { notIn: ["WON", "LOST"] } },
        include: { qualifications: true },
      },
    },
  });

  const deferred = await db.insightReview.findMany({
    where: { reviewId: review.id, insight: { status: { not: "REJECTED" } } },
    include: { insight: true },
  });

  const toReviewAction = (
    a: (typeof account.actions)[number],
  ): ReviewAction => ({
    id: a.id,
    title: a.title,
    owner: a.owner,
    dueDate: a.dueDate?.toISOString() ?? null,
    status: a.status,
  });
  const openActions = account.actions.filter(
    (a) => a.status !== "COMPLETED" && a.status !== "CANCELLED",
  );

  return {
    periodStart: start.toISOString(),
    periodEnd: end.toISOString(),
    newInsights: account.insights
      .filter((i) => isInsightChange(i, start, end))
      .map((i) => ({
        id: i.id,
        title: i.title,
        statement: i.statement,
        informationType: i.informationType,
        status: i.status,
        confidence: i.confidence,
        observedAt: i.observedAt.toISOString(),
        aiGenerated: i.aiGenerated,
        sources: i.sourceLinks.map((link) => link.source.title),
      })),
    completedActions: account.actions.flatMap((a) =>
      a.completedAt && isInPeriod(a.completedAt, start, end)
        ? [
            {
              id: a.id,
              title: a.title,
              owner: a.owner,
              completedAt: a.completedAt.toISOString(),
              outcome: a.outcome,
            },
          ]
        : [],
    ),
    answeredGaps: account.knowledgeGaps
      .filter(
        (g) => g.status === "ANSWERED" && isInPeriod(g.resolvedAt, start, end),
      )
      .map((g) => ({
        id: g.id,
        question: g.question,
        resolution: g.resolution,
      })),
    goals: account.goals.map((g) => ({
      id: g.id,
      title: g.title,
      status: g.status,
      progressAssessment: g.progressAssessment,
      initiatives: g.initiatives.map((i) => ({
        id: i.id,
        title: i.title,
        status: i.status,
        nextMilestone: i.nextMilestone,
      })),
    })),
    risks: [...account.risks]
      .sort((a, b) => levelRank[a.impact] - levelRank[b.impact])
      .map((r) => ({
        id: r.id,
        description: r.description,
        likelihood: r.likelihood,
        impact: r.impact,
        mitigation: r.mitigation,
        owner: r.owner,
      })),
    // Only strategically important gaps: the full list lives on the Customer
    // Intelligence Insights page.
    gaps: account.knowledgeGaps
      .filter(
        (g) =>
          (g.status === "OPEN" || g.status === "INVESTIGATING") &&
          (g.importance === "CRITICAL" || g.importance === "HIGH"),
      )
      .sort((a, b) => levelRank[a.importance] - levelRank[b.importance])
      .map((g) => ({
        id: g.id,
        question: g.question,
        whyItMatters: g.whyItMatters,
        importance: g.importance,
        accepted: g.accepted,
        affects: [
          ...g.goalLinks.map((l) => `Goal: ${l.goal.title}`),
          ...g.initiativeLinks.map((l) => `Initiative: ${l.initiative.title}`),
          ...g.opportunityLinks.map(
            (l) => `Opportunity: ${l.opportunity.title}`,
          ),
        ],
      })),
    opportunities: account.opportunities.map((o) => ({
      id: o.id,
      title: o.title,
      stage: o.stage,
      customerNeed: o.customerNeed,
      qualifications: o.qualifications.map((q) => ({
        dimension: q.dimension,
        state: q.state,
        note: q.note,
      })),
    })),
    overdueActions: openActions
      .filter((a) => isOverdue(a, now))
      .map(toReviewAction),
    nextActions: openActions
      .filter((a) => !isOverdue(a, now))
      .map(toReviewAction),
    deferredInsights: deferred.map(({ insight }) => ({
      id: insight.id,
      title: insight.title,
      statement: insight.statement,
      soWhat: insight.soWhat,
      awaitingPlanDecision: insight.affectsAccountPlan,
    })),
  };
}
