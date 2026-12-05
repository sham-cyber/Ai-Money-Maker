import { useState, type FormEvent } from "react";
import type { BossView } from "../hooks";
import { browserZone, fmtINR, fmtIST, localToISO, managerName, rupeesToPaise, sourcesOf, todayIST, useRun } from "../lib";
import { Empty, ErrorLine, Field, Panel, Pill, SourcePicker, btnPrimary, inputCls } from "../ui";

export function FinancePanel({ view, ownerId }: { view: BossView; ownerId: string }) {
  const blank = () => ({ date: todayIST(), revenue: "", costs: "", costsComplete: false, reviewed: false, sourceIds: [] as string[] });
  const [f, setF] = useState(blank);
  const { run, error, setError, pending } = useRun(ownerId);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const revenueMinor = rupeesToPaise(f.revenue), costsMinor = rupeesToPaise(f.costs);
    if (revenueMinor === null || costsMinor === null) { setError("Enter revenue and costs in rupees, e.g. 48250.50 (max 2 decimals). Nothing is assumed."); return; }
    if (await run({ action: "finance_save", payload: { date: f.date, revenueMinor, costsMinor, currency: "INR", costsComplete: f.costsComplete, reviewed: f.reviewed, sourceIds: f.sourceIds } })) setF(blank());
  };
  const rows = [...view.finances].reverse().sort((a, b) => b.date.localeCompare(a.date));
  return (
    <div className="space-y-4">
      <div className="grid gap-4 xl:grid-cols-[380px_1fr]">
        <Panel title="Daily figures (INR)" hint="Stored as integer paise. Every source must be reviewed and dated the same day.">
          <form onSubmit={submit} className="space-y-3">
            <Field label="Reporting date"><input type="date" className={inputCls} value={f.date} onChange={e => setF({ ...f, date: e.target.value, sourceIds: [] })} data-testid="input-finance-date" /></Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Revenue (₹)"><input inputMode="decimal" className={inputCls} value={f.revenue} onChange={e => setF({ ...f, revenue: e.target.value })} data-testid="input-finance-revenue" /></Field>
              <Field label="Costs (₹)"><input inputMode="decimal" className={inputCls} value={f.costs} onChange={e => setF({ ...f, costs: e.target.value })} data-testid="input-finance-costs" /></Field>
            </div>
            <label className="flex gap-2 text-xs"><input type="checkbox" checked={f.costsComplete} onChange={e => setF({ ...f, costsComplete: e.target.checked })} data-testid="checkbox-costs-complete" />All costs for this day are included.</label>
            <label className="flex gap-2 text-xs"><input type="checkbox" checked={f.reviewed} onChange={e => setF({ ...f, reviewed: e.target.checked })} data-testid="checkbox-finance-reviewed" />I reviewed these figures.</label>
            <Field label={`Sources dated ${f.date}`}><SourcePicker testId="picker-finance-sources" sources={sourcesOf(view)} filterDate={f.date} value={f.sourceIds} onChange={v => setF({ ...f, sourceIds: v })} /></Field>
            <button className={btnPrimary} disabled={pending || !f.sourceIds.length} data-testid="button-save-finance">{pending ? "Saving…" : "Save figures"}</button>
            <ErrorLine error={error} />
          </form>
        </Panel>
        <Panel title="Ledger" hint="A loss brief is available only for reviewed, cost-complete days with negative profit.">
          {!rows.length ? <Empty>No daily figures recorded.</Empty> : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="font-mono-ui text-left text-[10px] uppercase tracking-wider text-muted-foreground"><tr><th className="py-2">Date</th><th>Revenue</th><th>Costs</th><th>Result</th><th>Status</th></tr></thead>
                <tbody>{rows.map(x => {
                  const p = x.revenueMinor - x.costsMinor;
                  return (
                    <tr key={x.id} data-testid={`row-finance-${x.id}`} className="border-t border-border">
                      <td className="py-2 font-mono-ui text-xs">{x.date}</td><td>{fmtINR(x.revenueMinor)}</td><td>{fmtINR(x.costsMinor)}</td>
                      <td className={!x.reviewed || !x.costsComplete ? "text-muted-foreground" : p < 0 ? "font-bold text-destructive" : "font-bold text-primary"}>
                        {!x.reviewed || !x.costsComplete ? `Unverified difference ${fmtINR(p)}`
                          : p === 0 ? "Reported break-even" : p < 0 ? `Reported loss ${fmtINR(-p)}` : `Reported profit ${fmtINR(p)}`}
                      </td>
                      <td className="space-x-1">{!x.reviewed && <Pill s="unreviewed" />}{!x.costsComplete && <Pill s="unreviewed" label="costs partial" />}{x.reviewed && x.costsComplete && <Pill s={p < 0 ? "loss" : "profit"} label="complete" />}</td>
                    </tr>
                  );
                })}</tbody>
              </table>
            </div>
          )}
        </Panel>
      </div>
      <BriefsPanel view={view} ownerId={ownerId} />
    </div>
  );
}

function BriefsPanel({ view, ownerId }: { view: BossView; ownerId: string }) {
  const eligible = view.finances.filter(x => x.reviewed && x.costsComplete && x.revenueMinor < x.costsMinor && !view.briefs.some(b => b.financeId === x.id));
  const blank = () => ({ financeId: eligible[0]?.id ?? "", managerId: view.managers[0]?.id ?? "", causes: "", recoveryOptions: "", deadline: "", decisionRequested: "" });
  const [f, setF] = useState(blank);
  const [decisions, setDecisions] = useState<Record<string, string>>({});
  const make = useRun(ownerId), act = useRun(ownerId);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const deadline = localToISO(f.deadline);
    if (!deadline) { make.setError("Choose a review deadline."); return; }
    if (await make.run({ action: "brief_save", payload: { financeId: f.financeId, managerId: f.managerId, causes: f.causes, recoveryOptions: f.recoveryOptions, decisionRequested: f.decisionRequested, deadline } })) setF(blank());
  };
  return (
    <div className="grid gap-4 xl:grid-cols-[380px_1fr]">
      <Panel title="Loss recovery brief" hint="Causes, recovery options, responsible manager and deadline, for your decision.">
        {!eligible.length || !view.managers.length ? <Empty>No eligible loss day. Needs a reviewed, cost-complete record with negative profit and an assigned manager.</Empty> : (
          <form onSubmit={submit} className="space-y-3">
            <Field label="Loss day"><select className={inputCls} value={f.financeId} onChange={e => setF({ ...f, financeId: e.target.value })} data-testid="select-brief-finance">{eligible.map(x => <option key={x.id} value={x.id}>{x.date} · loss {fmtINR(x.costsMinor - x.revenueMinor)}</option>)}</select></Field>
            <Field label="Responsible manager"><select className={inputCls} value={f.managerId} onChange={e => setF({ ...f, managerId: e.target.value })} data-testid="select-brief-manager">{view.managers.map(m => <option key={m.id} value={m.id}>{managerName(view, m.id)}</option>)}</select></Field>
            <Field label="Causes (from evidence)"><textarea rows={3} className={inputCls} value={f.causes} onChange={e => setF({ ...f, causes: e.target.value })} data-testid="input-brief-causes" /></Field>
            <Field label="Recovery options"><textarea rows={3} className={inputCls} value={f.recoveryOptions} onChange={e => setF({ ...f, recoveryOptions: e.target.value })} data-testid="input-brief-options" /></Field>
            <Field label="Decision requested from owner"><textarea rows={2} className={inputCls} value={f.decisionRequested} onChange={e => setF({ ...f, decisionRequested: e.target.value })} data-testid="input-brief-decision" /></Field>
            <Field label="Review deadline" note={`Entered in your browser time zone (${browserZone}); shown in IST.`}><input type="datetime-local" className={inputCls} value={f.deadline} onChange={e => setF({ ...f, deadline: e.target.value })} data-testid="input-brief-deadline" /></Field>
            <button className={btnPrimary} disabled={make.pending} data-testid="button-save-brief">{make.pending ? "Saving…" : "Save brief draft"}</button>
            <ErrorLine error={make.error} />
          </form>
        )}
      </Panel>
      <Panel title="Briefs">
        <ErrorLine error={act.error} />
        <div className="mt-2 space-y-2">
          {!view.briefs.length ? <Empty>No loss briefs.</Empty> : [...view.briefs].reverse().map(b => (
            <article key={b.id} data-testid={`card-brief-${b.id}`} className="rounded-xl border border-border p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2"><Pill s={b.status} /><b className="flex-1 text-destructive">Loss {fmtINR(b.lossMinor)}</b><span className="font-mono-ui text-[10px] text-muted-foreground">due {fmtIST(b.deadline)}</span></div>
              <p className="mt-1 text-xs text-muted-foreground">{managerName(view, b.managerId)} · {b.evidenceIds.length} source(s)</p>
              <dl className="mt-2 grid gap-1 text-xs"><dt className="font-bold">Causes</dt><dd className="whitespace-pre-wrap">{b.causes}</dd><dt className="font-bold">Recovery options</dt><dd className="whitespace-pre-wrap">{b.recoveryOptions}</dd><dt className="font-bold">Decision requested</dt><dd className="whitespace-pre-wrap">{b.decisionRequested}</dd>{b.ownerDecision && <><dt className="font-bold">Owner decision</dt><dd className="whitespace-pre-wrap">{b.ownerDecision}</dd></>}</dl>
              {b.status === "draft" && <button className={`${btnPrimary} mt-2`} data-testid={`button-submit-brief-${b.id}`} onClick={() => void act.run({ action: "brief_submit", payload: { id: b.id } })}>Submit for decision</button>}
              {b.status === "awaiting_owner" && (
                <div className="mt-2 flex gap-2">
                  <input className={inputCls} placeholder="Your decision" value={decisions[b.id] ?? ""} onChange={e => setDecisions({ ...decisions, [b.id]: e.target.value })} data-testid={`input-decide-brief-${b.id}`} />
                  <button className={btnPrimary} disabled={!decisions[b.id]?.trim()} data-testid={`button-decide-brief-${b.id}`} onClick={async () => { if (await act.run({ action: "brief_decide", payload: { id: b.id, decision: decisions[b.id] } })) setDecisions({ ...decisions, [b.id]: "" }); }}>Record decision</button>
                </div>
              )}
            </article>
          ))}
        </div>
      </Panel>
    </div>
  );
}
