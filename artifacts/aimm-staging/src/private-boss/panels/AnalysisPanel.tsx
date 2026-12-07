import { useState, type FormEvent } from "react";
import { Sparkles } from "lucide-react";
import { ReadAloud } from "../ReadAloud";
import { useBossAnalyze, type BossView } from "../hooks";
import { fmtIST, sourcesOf, useRun } from "../lib";
import { Empty, ErrorLine, Field, Panel, Pill, btnGhost, btnPrimary, inputCls } from "../ui";
import { suanpowerStep1 } from "@workspace/aimm-staging-contracts";

/** Owner-initiated AI analysis. Runs only on explicit click when operator-approved and enabled. */
export function AnalysisPanel({ view, ownerId }: { view: BossView; ownerId: string }) {
  const ai = view.ai;
  const toggle = useRun(ownerId);
  const analyze = useBossAnalyze(ownerId);
  const [pin, setPin] = useState("");
  const [askPin, setAskPin] = useState(false);
  const [q, setQ] = useState("");
  const [instructions, setInstructions] = useState("");
  const [reviewed, setReviewed] = useState(false);
  const [indexed, setIndexed] = useState(false);
  const canEnable = ai.executionApproved && ai.configured && ai.pinConfigured && view.settings.dailyAiRequestCap > 0;
  const canRun = ai.enabled && ai.executionApproved && ai.dailyRequestsUsed < ai.dailyRequestsLimit;
  const titles = new Map(sourcesOf(view).map(s => [s.id, s]));

  const enable = async (e: FormEvent) => {
    e.preventDefault();
    const ok = await toggle.run({ action: "ai_enable", payload: { pin } });
    setPin("");
    if (ok) setAskPin(false);
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (canRun && q.trim().length >= 2) analyze.mutate({ query: q.trim(), instructions }, {
      onSuccess: () => setQ(""),
    });
  };
  const prepareStep1 = async () => {
    if (!reviewed) return;
    const exists = view.records.some(r => r.reviewed && r.title === suanpowerStep1.title && r.text === suanpowerStep1.text);
    const ok = exists || await toggle.run({ action: "record_save", payload: {
      title: suanpowerStep1.title, text: suanpowerStep1.text, date: suanpowerStep1.date,
      role: "finance", reviewed: true, classification: "business_record", notPolicyOrTraining: true,
    } });
    if (ok) { setQ(suanpowerStep1.query); setInstructions(suanpowerStep1.instructions); setIndexed(true); }
  };
  const blocked = !ai.executionApproved ? "Operator gate is closed. AI execution is not approved for this staging system."
    : !ai.configured || !ai.pinConfigured ? "Store a key, model and PIN in the vault first."
    : view.settings.dailyAiRequestCap === 0 ? "Daily AI request cap is 0. Raise it in Settings to approve spend." : null;

  return (
    <Panel title="Boss analysis (AI)" hint="Optional. When on, Boss reads your reviewed sources and proposes a summary with citations and follow-up questions for your review. One request per click, no retries, no fallback model."
      aside={<Pill s={ai.enabled ? "approved" : "stopped"} label={ai.enabled ? "AI on" : "AI off"} />}>
      <div className="font-mono-ui mb-3 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
        <span>operator gate: {ai.executionApproved ? "approved" : "closed"}</span>
        <span>today: {ai.dailyRequestsUsed}/{ai.dailyRequestsLimit}</span>
        <span>remaining: {ai.requestsRemaining}</span>
        <span>usage: {Math.round(ai.totalUsageSeconds)}s</span>
        {ai.enabledUntil && <span>on until {fmtIST(ai.enabledUntil)}</span>}
        {ai.model && <span>model: {ai.model}</span>}
      </div>
      {ai.enabled ? (
        <button className={btnGhost} disabled={toggle.pending} data-testid="button-ai-disable" onClick={() => void toggle.run({ action: "ai_disable", payload: {} })}>Turn AI off</button>
      ) : !canEnable ? (
        <p className="rounded-lg border border-dashed border-border px-3 py-2 text-xs text-muted-foreground" data-testid="text-ai-unavailable">Turning AI on is unavailable. {blocked}</p>
      ) : askPin ? (
        <form onSubmit={enable} className="flex flex-wrap items-end gap-2" autoComplete="off">
          <Field label="Vault PIN"><input type="password" inputMode="numeric" autoComplete="off" className={inputCls} value={pin} onChange={e => setPin(e.target.value)} data-testid="input-ai-pin" /></Field>
          <button className={btnPrimary} disabled={toggle.pending || !/^\d{4,8}$/.test(pin)} data-testid="button-ai-enable-confirm">Turn on</button>
          <button type="button" className={btnGhost} onClick={() => { setAskPin(false); setPin(""); }}>Cancel</button>
        </form>
      ) : (
        <button className={btnPrimary} data-testid="button-ai-enable" onClick={() => setAskPin(true)}>Turn AI on with PIN</button>
      )}
      <div className="mt-2"><ErrorLine error={toggle.error} /></div>

      <div className="mt-4 rounded-lg border border-border p-3 text-xs">
        <b>Step 1 — Suanpower GST RAG preparation (no AI charge)</b>
        <p className="my-2 whitespace-pre-wrap">{suanpowerStep1.text}</p>
        <label className="flex gap-2"><input type="checkbox" checked={reviewed} onChange={e => setReviewed(e.target.checked)} />I reviewed this public-source context and its limits; this does not verify GST registration.</label>
        <button type="button" className={`${btnGhost} mt-2`} disabled={!reviewed || toggle.pending || analyze.isPending}
          onClick={() => void prepareStep1()} data-testid="button-index-suanpower">Index Step 1 and load prompt</button>
        {indexed && <p role="status" className="mt-2">Evidence indexed in your account. Instructions loaded separately and will be sent with the model request.</p>}
      </div>
      <label className="mt-3 block text-xs font-bold">Your prompt instructions (sent to SIE, not treated as company facts)
        <textarea className={`${inputCls} mt-1 min-h-24 font-normal`} value={instructions} maxLength={1500} onChange={e => setInstructions(e.target.value)} data-testid="input-boss-instructions" />
      </label>
        <form onSubmit={submit} className="mt-3 flex gap-2">
          <input className={inputCls} value={q} maxLength={500} placeholder="Why did Production costs rise this week?" onChange={e => setQ(e.target.value)} data-testid="input-analyze" />
          <button className={btnPrimary} disabled={!canRun || analyze.isPending || q.trim().length < 2} data-testid="button-analyze"><Sparkles className="h-4 w-4" />{analyze.isPending ? "Analysing…" : "Analyse"}</button>
        </form>
      <p className="mt-2 text-xs text-muted-foreground">One click = one SIE request. Request limit: 7 seconds; independent worker backup stop: 10 seconds. AI turns off after the answer or provider failure. No web search, automatic follow-up or retry. A manual new attempt may incur a new charge. Dollar charge is unknown unless verified by SIE billing.</p>
      <div className="mt-2"><ErrorLine error={analyze.isError ? (analyze.error as Error).message : null} /></div>
      {analyze.data && (
        <article className="mt-3 rounded-xl border border-primary/30 bg-primary/5 p-3 text-sm" data-testid="card-analysis-result">
          <Pill s="draft" label="proposal for review" />
          <p className="mt-2 whitespace-pre-wrap">{analyze.data.summary}</p>
          <ReadAloud text={[analyze.data.summary, ...analyze.data.questions].join(" ")} id={analyze.data.analysisId} />
          {analyze.data.questions.length > 0 && <ul className="mt-2 list-disc pl-5 text-xs">{analyze.data.questions.map((x, i) => <li key={i}>{x}</li>)}</ul>}
          <p className="mt-2 text-xs font-bold">Sources</p>
          {analyze.data.sources.map(s => <p key={s.id} className="font-mono-ui text-[11px] text-muted-foreground">{s.sourceType} · {s.date} · {s.title} · {s.id.slice(0, 8)}</p>)}
        </article>
      )}

      <p className="mb-2 mt-5 text-sm font-bold">History</p>
      {!view.analyses.length ? <Empty>No analyses. Nothing is generated while AI is off.</Empty> : (
        <div className="space-y-2">
          {[...view.analyses].reverse().map(a => (
            <article key={a.id} data-testid={`card-analysis-${a.id}`} className="rounded-xl border border-border p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2"><Pill s={a.status === "completed" ? "approved" : a.status === "failed" ? "loss" : "draft"} label={a.status} /><b className="flex-1">{a.question}</b><span className="font-mono-ui text-[10px] text-muted-foreground">{fmtIST(a.createdAt)} · {a.model}</span></div>
              {a.summary && <p className="mt-1 whitespace-pre-wrap text-xs">{a.summary}</p>}
              {a.status === "failed" && <button type="button" className={`${btnGhost} mt-2`} disabled={analyze.isPending} onClick={() => {
                setQ(a.question); setInstructions(a.instructions || "");
              }}>Load saved prompt for a new manual attempt</button>}
              {a.status === "completed" && a.summary && <ReadAloud text={[a.summary, ...a.questions].join(" ")} id={`history-${a.id}`} />}
              {a.questions.length > 0 && <ul className="mt-1 list-disc pl-5 text-xs text-muted-foreground">{a.questions.map((x, i) => <li key={i}>{x}</li>)}</ul>}
              {a.evidenceIds.length > 0 && <p className="font-mono-ui mt-1 text-[10px] text-muted-foreground">Cites: {a.evidenceIds.map(id => { const s = titles.get(id); return s ? `${s.title} (${s.date})` : id.slice(0, 8); }).join("; ")}</p>}
            </article>
          ))}
        </div>
      )}
    </Panel>
  );
}
