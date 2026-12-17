// Pure Account Review rules: no database access here, so every rule can be
// tested with plain objects (account-review.test.ts). Loading the data is
// done separately in account-review-data.ts.

// --- Shapes ---

// All dates are ISO strings, not Date objects. The same shape is used for live
// data and for the saved snapshot, and JSON has no Date type.
export type ReviewEvidence = {
  periodStart: string;
  periodEnd: string;
  newInsights: {
    id: string;
    title: string;
    statement: string;
    informationType: string;
    status: string;
    confidence: string;
    observedAt: string;
    aiGenerated: boolean;
    sources: string[];
  }[];
  completedActions: {
    id: string;
    title: string;
    owner: string | null;
    completedAt: string;
    outcome: string | null;
  }[];
  answeredGaps: { id: string; question: string; resolution: string | null }[];
  goals: {
    id: string;
    title: string;
    status: string;
    progressAssessment: string | null;
    initiatives: {
      id: string;
      title: string;
      status: string;
      nextMilestone: string | null;
    }[];
  }[];
  risks: {
    id: string;
    description: string;
    likelihood: string;
    impact: string;
    mitigation: string | null;
    owner: string;
  }[];
  gaps: {
    id: string;
    question: string;
    whyItMatters: string | null;
    importance: string;
    accepted: boolean;
    affects: string[]; // Goals, Initiatives and Opportunities depending on the answer
  }[];
  opportunities: {
    id: string;
    title: string;
    stage: string;
    customerNeed: string;
    qualifications: { dimension: string; state: string; note: string | null }[];
  }[];
  overdueActions: ReviewAction[];
  nextActions: ReviewAction[];
  deferredInsights: {
    id: string;
    title: string;
    statement: string;
    soWhat: string | null;
    awaitingPlanDecision: boolean;
  }[];
};

export type ReviewAction = {
  id: string;
  title: string;
  owner: string | null;
  dueDate: string | null;
  status: string;
};

export type DecisionOption = "PRIORITISE" | "OBSERVE" | "STOP";

export const DECISION_OPTION_LABEL: Record<DecisionOption, string> = {
  PRIORITISE: "Prioritise",
  OBSERVE: "Observe",
  STOP: "Stop",
};

// MATILDA's prepared text. Stored in AccountReview.generatedSummary.
export type ReviewSummary = {
  whatChanged: string;
  whatWeLearned: string;
  decisionRequired: string;
  recommendation: { option: DecisionOption; what: string; why: string };
  suggestedActions: string[];
};

// Only the narrative is editable. A recommendation stays MATILDA's own; the
// human answer to it is a Decision. Stored in AccountReview.editedSummary.
export type EditedSummary = Pick<
  ReviewSummary,
  "whatChanged" | "whatWeLearned" | "decisionRequired"
>;

// One item in AccountReview.decisions (docs/data-model.md "Decision structure
// within a Review").
export type ReviewDecision = {
  id: string;
  option: DecisionOption;
  text: string;
  rationale: string;
  approver: string;
  decidedAt: string;
  relatedTo: { type: string; id: string; title: string } | null;
  actionIds: string[];
};

// --- JSON helpers (SQLite stores these fields as text) ---

export function parseDecisions(json: string | null): ReviewDecision[] {
  return json ? (JSON.parse(json) as ReviewDecision[]) : [];
}

export function parseSummary(json: string | null): ReviewSummary | null {
  return json ? (JSON.parse(json) as ReviewSummary) : null;
}

// A human edit always wins over generated text.
export function narrativeOf(review: {
  generatedSummary: string | null;
  editedSummary: string | null;
}): EditedSummary | null {
  return review.editedSummary
    ? (JSON.parse(review.editedSummary) as EditedSummary)
    : parseSummary(review.generatedSummary);
}

// --- Rules ---

// An open Review keeps covering new changes until someone finalises it. Only
// then is its end date fixed.
export function effectivePeriodEnd(
  review: { status: string; reviewPeriodEnd: Date },
  now: Date,
): Date {
  return review.status === "FINALISED" ? review.reviewPeriodEnd : now;
}

export function isInPeriod(
  date: Date | null | undefined,
  start: Date,
  end: Date,
): boolean {
  return Boolean(date && date >= start && date <= end);
}

// An Insight is a change if it was observed, recorded or validated in the
// period. "Recorded" matters: something seen in June but entered in November
// is still new to the Account team in November.
export function isInsightChange(
  insight: { observedAt: Date; createdAt: Date; validatedAt: Date | null },
  start: Date,
  end: Date,
): boolean {
  return [insight.observedAt, insight.createdAt, insight.validatedAt].some(
    (date) => isInPeriod(date, start, end),
  );
}

// A PROPOSED Action is only a suggestion. Nobody has committed to it, so it
// cannot be late. An Action due today is not late until tomorrow.
export function isOverdue(
  action: { status: string; dueDate: Date | null },
  now: Date,
): boolean {
  const committed =
    action.status === "PLANNED" || action.status === "IN_PROGRESS";
  if (!committed || !action.dueDate) return false;
  // Due dates are stored as midnight UTC, so compare with midnight UTC today.
  const startOfToday = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
  );
  return action.dueDate.getTime() < startOfToday;
}

// Returns the reason a Review cannot be finalised, or null if it can.
export function finaliseBlocker(
  review: { status: string; decisions: string | null },
  finalisedBy: string,
): string | null {
  if (review.status === "FINALISED") return "This Review is already finalised.";
  if (review.status !== "IN_REVIEW") return "Start the Review first.";
  if (parseDecisions(review.decisions).length === 0)
    return "Record at least one Decision before finalising.";
  if (!finalisedBy.trim()) return "Choose who is finalising this Review.";
  return null;
}

// --- Deterministic "MATILDA" preparation ---

function count(n: number, singular: string, plural = singular + "s") {
  return `${n} ${n === 1 ? singular : plural}`;
}

export function dimensionLabel(dimension: string) {
  return dimension.toLowerCase().replaceAll("_", " ");
}

// Writes Review text from templates. This is NOT a model call, and the UI says
// so. A real AI adapter could later return the same ReviewSummary shape.
export function buildReviewSummary(
  evidence: ReviewEvidence,
  previousDecision?: string,
): ReviewSummary {
  const { newInsights, completedActions, gaps, opportunities } = evidence;

  const whatChanged =
    newInsights.length > 0
      ? `${count(newInsights.length, "Insight")} changed in this period: ${newInsights.map((i) => i.title).join("; ")}.`
      : "No Insights changed in this period.";

  const outcomes = completedActions.flatMap((a) =>
    a.outcome ? [a.outcome] : [],
  );
  const learnings = [
    ...outcomes,
    ...evidence.answeredGaps.map((g) =>
      `Answered: ${g.question} ${g.resolution ?? ""}`.trim(),
    ),
  ];
  const whatWeLearned = [
    learnings.length > 0
      ? learnings.join(" ")
      : "No Action outcomes or answered Knowledge Gaps were recorded in this period.",
    gaps.length > 0
      ? `${count(gaps.length, "important Knowledge Gap")} still open.`
      : "",
  ]
    .filter(Boolean)
    .join(" ");

  const opportunity = opportunities.find((o) =>
    ["POTENTIAL", "VALIDATING"].includes(o.stage),
  );
  const stateOf = (dimension: string) =>
    opportunity?.qualifications.find((q) => q.dimension === dimension)?.state;
  const missing =
    opportunity?.qualifications
      .filter((q) => q.state === "MISSING")
      .map((q) => dimensionLabel(q.dimension)) ?? [];
  // Need plus sponsor is the minimum evidence for suggesting more investment.
  const readyToInvest =
    stateOf("CUSTOMER_NEED") === "CONFIRMED" &&
    stateOf("SPONSOR") === "CONFIRMED";

  let decisionRequired: string;
  if (previousDecision) {
    decisionRequired = `The last Review decided: "${previousDecision}" Should NOVA continue, adjust or stop?`;
  } else if (opportunity) {
    decisionRequired = `Should NOVA invest further in "${opportunity.title}" before the Opportunity is qualified?`;
  } else {
    decisionRequired =
      "Does anything in this period require a change to the Account Plan?";
  }

  const recommendation: ReviewSummary["recommendation"] =
    opportunity && readyToInvest
      ? {
          option: "PRIORITISE",
          what: `Consider further focused investment in "${opportunity.title}".`,
          why:
            "The customer need and a sponsor are confirmed." +
            (missing.length > 0
              ? ` Still missing: ${missing.join(", ")}.`
              : ""),
        }
      : {
          option: "OBSERVE",
          what: "Continue validation without further material investment.",
          why: "There is no confirmed combination of customer need and sponsor to support more investment yet.",
        };

  return {
    whatChanged,
    whatWeLearned,
    decisionRequired,
    recommendation,
    // The next useful step is answering what the team does not know.
    suggestedActions: gaps
      .filter((g) => g.accepted)
      .slice(0, 3)
      .map((g) => `Find out: ${g.question}`),
  };
}
