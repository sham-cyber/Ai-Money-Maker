export type BossMode = "core" | "royal";
export type BossOutcome =
  | "not_started"
  | "success"
  | "unavailable"
  | "invalid_output"
  | "timeout"
  | "unauthorized"
  | "rate_limited"
  | "safety_block";

/** Offline routing plan only. This module cannot invoke a provider or start a job. */
export function planBossRoute(
  mode: BossMode,
  outcome: BossOutcome,
  options: {
    aiAuthorized: boolean;
    requestsRemaining: number;
    bossBudgetApproved: boolean;
  },
) {
  if (mode !== "core" && mode !== "royal")
    return { route: "blocked", reason: "Unknown mode. No operation is permitted." } as const;
  if (!options.aiAuthorized)
    return { route: "blocked", reason: "AI is off or authorization is missing." } as const;
  if (!Number.isSafeInteger(options.requestsRemaining) || options.requestsRemaining < 1)
    return { route: "blocked", reason: "No provider-request allowance remains." } as const;
  if (outcome === "success")
    return { route: "complete", reason: "Keep the Boss result. No second request or model is permitted." } as const;
  if (outcome !== "not_started")
    return { route: "blocked", reason: "Stop this operation. No fallback, automatic retry or second model is permitted." } as const;
  if (!options.bossBudgetApproved)
    return { route: "blocked", reason: "Boss model and spending approval are not configured." } as const;
  return {
    route: "boss",
    reason: mode === "royal"
      ? "Boss handles fuller analysis in one approved request. All guardrails remain."
      : "Boss handles concise analysis in one approved request. All guardrails remain.",
  } as const;
}

type ReviewedAmount = {
  /** Integer minor units, e.g. paise, to avoid floating-point profit comparisons. */
  amountMinor: number;
  currency: string;
  period: string;
  sourceRef: string;
  reviewed: boolean;
};

/** Offline evidence gate, not an accounting service or an external notification. */
export function assessBossFinance(evidence: {
  revenue: ReviewedAmount;
  costs: ReviewedAmount;
  costsComplete: boolean;
  freshnessConfirmed: boolean;
}) {
  const amounts = [evidence.revenue, evidence.costs];
  const valid = evidence.costsComplete && evidence.freshnessConfirmed
    && amounts.every(a => a.reviewed && Number.isSafeInteger(a.amountMinor)
      && a.amountMinor >= 0 && a.currency.trim() && a.period.trim() && a.sourceRef.trim())
    && evidence.revenue.currency === evidence.costs.currency
    && evidence.revenue.period === evidence.costs.period;
  if (!valid) return {
    status: "unverified",
    ownerLossEscalation: false,
    financialDecisionsAllowed: false,
    reason: "Stop financial decisions and request evidence review. Unknown is neither profit nor loss.",
  } as const;
  const profitMinor = evidence.revenue.amountMinor - evidence.costs.amountMinor;
  if (profitMinor < 0) return {
    status: "loss",
    profitMinor,
    ownerLossEscalation: true,
    financialDecisionsAllowed: false,
    reason: "Boss must prepare the loss evidence and a recovery proposal for the owner's decision.",
    requiredBrief: ["reporting period", "revenue and complete costs", "source references",
      "possible causes and uncertainties", "recovery options and estimated costs",
      "responsible manager", "review deadline", "owner decision requested"],
  } as const;
  return {
    status: "no_loss",
    profitMinor,
    ownerLossEscalation: false,
    financialDecisionsAllowed: false,
    reason: "No loss-based owner escalation. Boss stays within existing operational authority.",
  } as const;
}
