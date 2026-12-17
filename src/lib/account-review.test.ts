// Tests for the Account Review rules. Run with: npm test
// Uses Node's built-in test runner, so no extra package is needed.

import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildReviewSummary,
  effectivePeriodEnd,
  finaliseBlocker,
  isInsightChange,
  isOverdue,
  narrativeOf,
  type ReviewEvidence,
} from "./account-review";

const now = new Date("2026-12-17T14:00:00Z");
const start = new Date("2026-09-01");

const emptyEvidence: ReviewEvidence = {
  periodStart: start.toISOString(),
  periodEnd: now.toISOString(),
  newInsights: [],
  completedActions: [],
  answeredGaps: [],
  goals: [],
  risks: [],
  gaps: [],
  opportunities: [],
  overdueActions: [],
  nextActions: [],
  deferredInsights: [],
};

test("a committed Action past its due date is overdue", () => {
  const dueDate = new Date("2026-12-10");
  assert.equal(isOverdue({ status: "PLANNED", dueDate }, now), true);
  assert.equal(isOverdue({ status: "IN_PROGRESS", dueDate }, now), true);
});

test("a suggested, finished or undated Action is never overdue", () => {
  const dueDate = new Date("2026-12-10");
  assert.equal(isOverdue({ status: "PROPOSED", dueDate }, now), false);
  assert.equal(isOverdue({ status: "COMPLETED", dueDate }, now), false);
  assert.equal(isOverdue({ status: "PLANNED", dueDate: null }, now), false);
});

test("an Action due today is not overdue yet", () => {
  const dueDate = new Date("2026-12-17");
  assert.equal(isOverdue({ status: "PLANNED", dueDate }, now), false);
});

test("an old observation counts as a change if recorded or validated in the period", () => {
  const observedAt = new Date("2026-06-10");
  const old = { observedAt, createdAt: observedAt, validatedAt: null };
  const inPeriod = new Date("2026-11-01");
  assert.equal(isInsightChange(old, start, now), false);
  assert.equal(
    isInsightChange({ ...old, createdAt: inPeriod }, start, now),
    true,
  );
  assert.equal(
    isInsightChange({ ...old, validatedAt: inPeriod }, start, now),
    true,
  );
});

test("the period stays open until the Review is finalised", () => {
  const reviewPeriodEnd = new Date("2026-11-26");
  assert.equal(
    effectivePeriodEnd({ status: "IN_REVIEW", reviewPeriodEnd }, now),
    now,
  );
  assert.equal(
    effectivePeriodEnd({ status: "FINALISED", reviewPeriodEnd }, now),
    reviewPeriodEnd,
  );
});

test("finalising needs a started Review, a Decision and a named person", () => {
  const decisions = JSON.stringify([{ id: "d1" }]);
  const open = { status: "IN_REVIEW", decisions };
  assert.equal(finaliseBlocker(open, "Astrid Lindqvist"), null);
  assert.match(finaliseBlocker(open, " ")!, /who/);
  assert.match(finaliseBlocker({ ...open, decisions: null }, "A")!, /Decision/);
  assert.match(finaliseBlocker({ ...open, status: "DRAFT" }, "A")!, /Start/);
  assert.match(
    finaliseBlocker({ ...open, status: "FINALISED" }, "A")!,
    /already/,
  );
});

test("a human edit wins over generated text", () => {
  const generatedSummary = JSON.stringify({ whatChanged: "MATILDA" });
  const editedSummary = JSON.stringify({ whatChanged: "Human" });
  assert.equal(
    narrativeOf({ generatedSummary, editedSummary })?.whatChanged,
    "Human",
  );
  assert.equal(
    narrativeOf({ generatedSummary, editedSummary: null })?.whatChanged,
    "MATILDA",
  );
});

test("MATILDA only recommends investing when need and sponsor are confirmed", () => {
  const withSponsor = (state: string): ReviewEvidence => ({
    ...emptyEvidence,
    opportunities: [
      {
        id: "o1",
        title: "Advisory",
        stage: "VALIDATING",
        customerNeed: "",
        qualifications: [
          { dimension: "CUSTOMER_NEED", state: "CONFIRMED", note: null },
          { dimension: "SPONSOR", state, note: null },
        ],
      },
    ],
  });
  const option = (evidence: ReviewEvidence) =>
    buildReviewSummary(evidence).recommendation.option;
  assert.equal(option(withSponsor("CONFIRMED")), "PRIORITISE");
  assert.equal(option(withSponsor("MISSING")), "OBSERVE");
  assert.equal(option(emptyEvidence), "OBSERVE");
});

test("an empty period says so instead of inventing content", () => {
  const summary = buildReviewSummary(emptyEvidence);
  assert.match(summary.whatChanged, /No Insights changed/);
  assert.deepEqual(summary.suggestedActions, []);
});
