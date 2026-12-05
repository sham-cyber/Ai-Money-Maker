import { useState } from "react";
import { assessBossFinance, planBossRoute, type BossMode, type BossOutcome } from "../lib/boss-mode";

const storageKey = "aimm-staging.boss-mode-preview.v1";
const previewOptions = {
  aiAuthorized: true,
  requestsRemaining: 1,
  bossBudgetApproved: true,
};

export function BossModeSelector() {
  const [mode, setMode] = useState<BossMode>(() => {
    try { return localStorage.getItem(storageKey) === "royal" ? "royal" : "core"; }
    catch { return "core"; }
  });
  const [outcome, setOutcome] = useState<BossOutcome>("not_started");
  const [financeCase, setFinanceCase] = useState("unknown");
  const [storageError, setStorageError] = useState(false);
  const plan = planBossRoute(mode, outcome, previewOptions);
  const finance = assessBossFinance({
    revenue: { amountMinor: 10000000, currency: "INR", period: "fictional-example", sourceRef: "demo-revenue", reviewed: true },
    costs: { amountMinor: financeCase === "loss" ? 11000000 : 9000000, currency: "INR", period: "fictional-example", sourceRef: "demo-costs", reviewed: true },
    costsComplete: financeCase !== "unknown",
    freshnessConfirmed: financeCase !== "unknown",
  });
  function choose(next: BossMode) {
    setMode(next);
    try { localStorage.setItem(storageKey, next); setStorageError(false); }
    catch { setStorageError(true); }
  }
  return (
    <section className="col-span-full mt-5 w-full rounded-2xl border border-orange-200 bg-orange-50/70 p-4 text-left" aria-labelledby="boss-mode-title" data-testid="boss-mode-selector">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="boss-mode-title" className="text-base font-bold text-slate-900">AI Boss · Core / Royal</h2>
          <p className="mt-1 text-xs text-slate-700">Staging routing preview · Live AI stays OFF</p>
        </div>
        <div role="group" aria-label="Choose a Boss routing preview" className="flex gap-1 rounded-xl border border-slate-300 bg-white p-1">
          {(["core", "royal"] as const).map(value => (
            <button key={value} type="button" aria-pressed={mode === value} onClick={() => choose(value)}
              data-testid={`boss-mode-${value}`}
              className={`rounded-lg px-5 py-2 text-sm font-bold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 ${mode === value ? "bg-blue-800 text-white" : "text-slate-700 hover:bg-slate-100"}`}>
              {value === "core" ? "Core" : "Royal"}
            </button>
          ))}
        </div>
      </div>
      <p className="mt-3 text-sm leading-6 text-slate-800" aria-live="polite">
        {mode === "core"
          ? "Core: Boss gives concise analysis. One approved request; no fallback or automatic retry."
          : "Royal: Boss gives fuller analysis. The same strict limits apply; no fallback or automatic retry."}
      </p>
      <label className="mt-3 block text-xs font-semibold text-slate-700" htmlFor="boss-preview-outcome">Offline scenario</label>
      <select id="boss-preview-outcome" value={outcome} onChange={event => setOutcome(event.target.value as BossOutcome)}
        className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 text-sm text-slate-900">
        <option value="not_started">New report</option>
        <option value="success">Boss succeeded</option>
        <option value="unavailable">Boss unavailable</option>
        <option value="invalid_output">Boss returned invalid output</option>
        <option value="timeout">Boss timed out</option>
        <option value="unauthorized">Credentials rejected</option>
        <option value="rate_limited">Request limit reached</option>
        <option value="safety_block">Safety block</option>
      </select>
      <p role="status" className="mt-2 text-sm text-blue-900" data-testid="boss-route-preview">
        Preview: <strong>{plan.route}</strong> — {plan.reason}
      </p>
      <label className="mt-3 block text-xs font-semibold text-slate-700" htmlFor="boss-finance-preview">Fictional financial evidence</label>
      <select id="boss-finance-preview" value={financeCase} onChange={event => setFinanceCase(event.target.value)}
        className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 text-sm text-slate-900">
        <option value="unknown">Incomplete / unverified evidence</option>
        <option value="profit">Reviewed revenue ₹1 lakh, costs ₹90,000</option>
        <option value="loss">Reviewed revenue ₹1 lakh, costs ₹1.1 lakh</option>
      </select>
      <p role="status" className="mt-2 text-sm text-blue-900" data-testid="boss-finance-result">
        <strong>{finance.status}</strong> — {finance.reason}
      </p>
      {finance.status === "loss" && <p className="mt-2 text-xs leading-5 text-slate-700">
        Owner brief required: {finance.requiredBrief.join("; ")}. No notification is sent by this preview.
      </p>}
      <p className="mt-2 text-xs font-semibold leading-5 text-slate-800">
        Boss handles routine proposals. Confirmed loss requires the owner’s decision and a recovery plan.
        No automatic spending, payment, staffing change or external contact.
      </p>
      <p className="mt-2 text-xs leading-5 text-slate-700">
        This fictional preview assumes authorization and one approved request slot. No model runs.
        Actual Boss model selection, budgets and server routing are not connected.
        Your choice is saved only in this browser; it is not an owner-account setting.
        Text can later go to speech; a calling provider is not connected.
      </p>
      {storageError && <p role="alert" className="mt-2 text-xs text-red-800">Browser storage is unavailable. This choice will reset when the page reloads.</p>}
    </section>
  );
}
