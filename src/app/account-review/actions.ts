"use server";

// Server Actions for Account Review (docs/user-journeys.md Journeys 6 and 7):
// prepare → edit → record Decisions → finalise. Every action returns
// { error } instead of failing silently, and <ActionForm> shows it.

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import type { ActionState } from "@/components/action-form";
import {
  buildReviewSummary,
  DECISION_OPTION_LABEL,
  finaliseBlocker,
  parseDecisions,
  parseSummary,
  type DecisionOption,
  type EditedSummary,
  type ReviewDecision,
} from "@/lib/account-review";
import { loadReviewEvidence } from "@/lib/account-review-data";

const DEFAULT_PERIOD_DAYS = 90;

function revalidateReview() {
  revalidatePath("/");
  revalidatePath("/account-plan");
  revalidatePath("/account-review/[id]", "page");
}

function text(formData: FormData, name: string): string {
  return String(formData.get(name) ?? "").trim();
}

// Returns null for an empty or impossible date such as "2026-13-45".
function parseDate(value: string): Date | null {
  const date = new Date(value);
  return value && !Number.isNaN(date.getTime()) ? date : null;
}

// The most recent Decision before this Review, so MATILDA can follow up on it.
async function previousDecisionText(accountId: string, reviewId: string) {
  const previous = await prisma.accountReview.findFirst({
    where: { accountId, status: "FINALISED", id: { not: reviewId } },
    orderBy: { finalisedAt: "desc" },
  });
  return parseDecisions(previous?.decisions ?? null).at(-1)?.text;
}

async function generateSummaryJson(
  review: Parameters<typeof loadReviewEvidence>[1],
) {
  const evidence = await loadReviewEvidence(prisma, review, new Date());
  const previous = await previousDecisionText(review.accountId, review.id);
  return JSON.stringify(buildReviewSummary(evidence, previous));
}

// --- Prepare ---

export async function prepareReview(
  _state: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const account = await prisma.account.findUnique({
    where: { id: text(formData, "accountId") },
    include: { reviews: { orderBy: { reviewPeriodEnd: "desc" } } },
  });
  if (!account) return { error: "Account not found." };
  // Two open Reviews would cover the same changes twice.
  if (account.reviews.some((r) => r.status !== "FINALISED"))
    return { error: "Finalise the open Review before preparing a new one." };

  const now = new Date();
  const lastReview = account.reviews[0];
  const review = await prisma.accountReview.create({
    data: {
      accountId: account.id,
      reviewDate:
        account.reviewDueAt && account.reviewDueAt > now
          ? account.reviewDueAt
          : now,
      // Continue exactly where the last Review stopped, so nothing is missed.
      reviewPeriodStart:
        lastReview?.reviewPeriodEnd ??
        new Date(now.getTime() - DEFAULT_PERIOD_DAYS * 86_400_000),
      reviewPeriodEnd: now,
      participants: account.accountTeam,
    },
  });
  await prisma.accountReview.update({
    where: { id: review.id },
    data: { generatedSummary: await generateSummaryJson(review) },
  });

  revalidateReview();
  redirect(`/account-review/${review.id}`);
}

// Replaces MATILDA's text only. editedSummary is never touched here, so
// regenerating cannot destroy somebody's edits.
export async function regenerateSummary(
  _state: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const review = await prisma.accountReview.findUnique({
    where: { id: text(formData, "reviewId") },
  });
  if (!review) return { error: "Review not found." };
  if (review.status === "FINALISED")
    return { error: "A finalised Review cannot be changed." };

  await prisma.accountReview.update({
    where: { id: review.id },
    data: { generatedSummary: await generateSummaryJson(review) },
  });
  revalidateReview();
  return {};
}

export async function startReview(
  _state: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { count } = await prisma.accountReview.updateMany({
    where: { id: text(formData, "reviewId"), status: "DRAFT" },
    data: { status: "IN_REVIEW" },
  });
  if (count === 0) return { error: "Only a draft Review can be started." };
  revalidateReview();
  return {};
}

// --- Edit ---

export async function saveNarrative(
  _state: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const edited: EditedSummary = {
    whatChanged: text(formData, "whatChanged"),
    whatWeLearned: text(formData, "whatWeLearned"),
    decisionRequired: text(formData, "decisionRequired"),
  };
  if (Object.values(edited).some((value) => !value))
    return { error: "Fill in all three fields." };

  const { count } = await prisma.accountReview.updateMany({
    where: { id: text(formData, "reviewId"), status: { not: "FINALISED" } },
    data: { editedSummary: JSON.stringify(edited) },
  });
  if (count === 0) return { error: "A finalised Review cannot be changed." };
  revalidateReview();
  return {};
}

export async function discardEdits(
  _state: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { count } = await prisma.accountReview.updateMany({
    where: { id: text(formData, "reviewId"), status: { not: "FINALISED" } },
    data: { editedSummary: null },
  });
  if (count === 0) return { error: "A finalised Review cannot be changed." };
  revalidateReview();
  return {};
}

// --- Decide ---

// Looks up what the Decision is about ("OPPORTUNITY:<id>"). Filtering on
// accountId prevents a link to another Account's data.
async function findRelated(target: string, accountId: string) {
  const [type, id] = target.split(":");
  const where = { id, accountId };
  const record =
    type === "GOAL"
      ? await prisma.goal.findFirst({ where })
      : type === "INITIATIVE"
        ? await prisma.initiative.findFirst({ where })
        : type === "OPPORTUNITY"
          ? await prisma.opportunity.findFirst({ where })
          : type === "INSIGHT"
            ? await prisma.insight.findFirst({ where })
            : null;
  if (!record) return null;
  return {
    type,
    id,
    title: record.title,
    initiativeId:
      type === "INITIATIVE"
        ? id
        : "initiativeId" in record
          ? record.initiativeId
          : null,
    opportunityId: type === "OPPORTUNITY" ? id : null,
  };
}

export async function recordDecision(
  _state: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const reviewId = text(formData, "reviewId");
  const option = text(formData, "option");
  const decisionText = text(formData, "text");
  const rationale = text(formData, "rationale");
  const approver = text(formData, "approver");
  if (!(option in DECISION_OPTION_LABEL))
    return { error: "Choose Prioritise, Observe or Stop." };
  if (!decisionText) return { error: "Write down what was decided." };
  if (!rationale) return { error: "Add the rationale for the Decision." };
  if (!approver) return { error: "Choose who approved the Decision." };

  const review = await prisma.accountReview.findUnique({
    where: { id: reviewId },
  });
  if (!review) return { error: "Review not found." };

  const target = text(formData, "relatedTo");
  const related = target ? await findRelated(target, review.accountId) : null;
  if (target && !related)
    return { error: "The linked item was not found on this Account." };

  // Only ticked rows become Actions: each one is a deliberate commitment.
  const suggested = parseSummary(review.generatedSummary)?.suggestedActions;
  const newActions: {
    id: string;
    title: string;
    owner: string;
    dueDate: Date;
  }[] = [];
  const rowCount = Number(formData.get("actionRows") ?? 0);
  for (let row = 0; row < rowCount; row++) {
    if (!formData.get(`action-${row}-include`)) continue;
    const title = text(formData, `action-${row}-title`);
    const owner = text(formData, `action-${row}-owner`);
    const dueDate = parseDate(text(formData, `action-${row}-due`));
    if (!title || !owner || !dueDate)
      return {
        error: `Action ${row + 1} needs a title, an owner and a due date.`,
      };
    newActions.push({ id: randomUUID(), title, owner, dueDate });
  }

  const decision: ReviewDecision = {
    id: randomUUID(),
    option: option as DecisionOption,
    text: decisionText,
    rationale,
    approver,
    decidedAt: new Date().toISOString(),
    relatedTo: related && {
      type: related.type,
      id: related.id,
      title: related.title,
    },
    actionIds: newActions.map((a) => a.id),
  };

  // A transaction: either the Decision and all its Actions are saved, or
  // nothing is. Otherwise a crash could leave a Decision without its Actions.
  const error = await prisma.$transaction(async (tx) => {
    // Read the Decisions again inside the transaction, in case another was
    // added since the check above.
    const current = await tx.accountReview.findUniqueOrThrow({
      where: { id: reviewId },
    });
    if (current.status !== "IN_REVIEW")
      return "Decisions can only be recorded while the Review is in progress.";

    await tx.accountReview.update({
      where: { id: reviewId },
      data: {
        decisions: JSON.stringify([
          ...parseDecisions(current.decisions),
          decision,
        ]),
      },
    });
    await tx.action.createMany({
      data: newActions.map((action) => ({
        ...action,
        accountId: review.accountId,
        reviewId,
        initiativeId: related?.initiativeId,
        opportunityId: related?.opportunityId,
        priority: "HIGH" as const,
        // PLANNED, not PROPOSED: a human confirmed the owner and date.
        status: "PLANNED" as const,
        // Keep the AI origin visible when MATILDA's wording was accepted as is.
        originType: suggested?.includes(action.title)
          ? ("MATILDA_SUGGESTION" as const)
          : ("HUMAN" as const),
      })),
    });
    return null;
  });
  if (error) return { error };

  revalidateReview();
  return {};
}

// --- Finalise ---

export async function finaliseReview(
  _state: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const reviewId = text(formData, "reviewId");
  const finalisedBy = text(formData, "finalisedBy");
  const nextReview = text(formData, "reviewDueAt");
  const reviewDueAt = parseDate(nextReview);
  if (nextReview && !reviewDueAt)
    return { error: "The next review date is not a valid date." };

  const error = await prisma.$transaction(async (tx) => {
    const review = await tx.accountReview.findUnique({
      where: { id: reviewId },
    });
    if (!review) return "Review not found.";
    const blocker = finaliseBlocker(review, finalisedBy);
    if (blocker) return blocker;

    // Freeze what the page shows right now. From here on the page reads this
    // copy, so later changes cannot rewrite what the team knew.
    const now = new Date();
    const evidence = await loadReviewEvidence(tx, review, now);
    await tx.accountReview.update({
      where: { id: reviewId },
      data: {
        status: "FINALISED",
        finalisedBy,
        finalisedAt: now,
        reviewPeriodEnd: now,
        finalSnapshot: JSON.stringify(evidence),
      },
    });
    await tx.account.update({
      where: { id: review.accountId },
      data: {
        lastReviewedAt: now,
        // An empty date field means "leave the planned date as it is".
        ...(reviewDueAt ? { reviewDueAt } : {}),
      },
    });
    return null;
  });
  if (error) return { error };

  revalidateReview();
  return {};
}
