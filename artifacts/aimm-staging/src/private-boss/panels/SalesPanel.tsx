import { useState, type FormEvent } from "react";
import type { BossView } from "../hooks";
import { browserZone, fmtIST, managerName, localToISO, sourcesOf, todayIST, useRun } from "../lib";
import { Confirm, Empty, ErrorLine, Field, Panel, Pill, SourcePicker, btnPrimary, inputCls } from "../ui";

export function SalesPanel({ view, ownerId }: { view: BossView; ownerId: string }) {
  const sales = view.managers.find(m => m.role === "sales" && m.consent);
  const blank = () => ({ issue: "", target: "", unit: "", endsAt: "", delegated: false });
  const [f, setF] = useState(blank);
  const [upd, setUpd] = useState<Record<string, { value: string; source: string[] }>>({});
  const make = useRun(ownerId), act = useRun(ownerId);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!sales) return;
    const target = Number(f.target), endsAt = localToISO(f.endsAt);
    if (!(target > 0)) { make.setError("Target must be a positive number."); return; }
    if (!endsAt) { make.setError("Choose an end time today."); return; }
    if (!f.delegated) { make.setError("Approve delegation to start the watch."); return; }
    if (await make.run({ action: "watch_start", payload: { managerId: sales.id, issue: f.issue, target, unit: f.unit, endsAt, delegationApproved: true } })) setF(blank());
  };
  const today = todayIST();
  return (
    <div className="grid gap-4 xl:grid-cols-[380px_1fr]">
      <Panel title="Sales watch" hint={`Every 2 hours within working hours, Boss prepares one internal checkpoint draft for the Sales manager (max ${view.settings.maxSalesCycles} cycles). Ends today. Never auto-sent.`}>
        {!sales ? <Empty>Assign a consenting Sales manager first.</Empty> : (
          <form onSubmit={submit} className="space-y-3">
            <p className="text-xs">Manager: <b>{sales.name}</b></p>
            <Field label="Issue"><textarea rows={2} className={inputCls} value={f.issue} onChange={e => setF({ ...f, issue: e.target.value })} data-testid="input-watch-issue" /></Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Target"><input inputMode="decimal" className={inputCls} value={f.target} onChange={e => setF({ ...f, target: e.target.value })} data-testid="input-watch-target" /></Field>
              <Field label="Unit"><input className={inputCls} placeholder="orders, ₹ lakh" value={f.unit} onChange={e => setF({ ...f, unit: e.target.value })} data-testid="input-watch-unit" /></Field>
            </div>
            <Field label="Ends at (today)" note={`Browser zone ${browserZone}; must be within ${view.settings.startHour}:00–${view.settings.endHour}:00 IST.`}><input type="datetime-local" className={inputCls} value={f.endsAt} onChange={e => setF({ ...f, endsAt: e.target.value })} data-testid="input-watch-end" /></Field>
            <label className="flex gap-2 text-xs"><input type="checkbox" checked={f.delegated} onChange={e => setF({ ...f, delegated: e.target.checked })} data-testid="checkbox-watch-delegation" />I delegate checkpoint drafting to Boss for this watch.</label>
            <button className={btnPrimary} disabled={make.pending} data-testid="button-start-watch">{make.pending ? "Starting…" : "Start watch"}</button>
            <ErrorLine error={make.error} />
          </form>
        )}
      </Panel>
      <Panel title="Watches">
        <ErrorLine error={act.error} />
        <div className="mt-2 space-y-2">
          {!view.watches.length ? <Empty>No sales watches.</Empty> : [...view.watches].reverse().map(w => {
            const u = upd[w.id] ?? { value: "", source: [] };
            return (
              <article key={w.id} data-testid={`card-watch-${w.id}`} className="rounded-xl border border-border p-3 text-sm">
                <div className="flex flex-wrap items-center gap-2"><Pill s={w.status} /><b className="flex-1">{w.issue}</b></div>
                <p className="font-mono-ui mt-1 text-[11px] text-muted-foreground">{managerName(view, w.managerId)} · latest {w.latestValue ?? "—"} / {w.target} {w.unit} · cycles {w.cycles} · next {fmtIST(w.nextAt)} · ends {fmtIST(w.endsAt)}</p>
                {w.status === "active" && (
                  <div className="mt-2 space-y-2 rounded-lg bg-secondary/60 p-2">
                    <div className="flex gap-2">
                      <input inputMode="decimal" className={inputCls} placeholder={`Current ${w.unit}`} value={u.value} onChange={e => setUpd({ ...upd, [w.id]: { ...u, value: e.target.value } })} data-testid={`input-watch-value-${w.id}`} />
                      <button className={btnPrimary} disabled={act.pending || u.value === "" || !u.source.length} data-testid={`button-update-watch-${w.id}`}
                        onClick={async () => { if (await act.run({ action: "watch_update", payload: { id: w.id, value: Number(u.value), sourceId: u.source[0] } })) setUpd({ ...upd, [w.id]: { value: "", source: [] } }); }}>Update</button>
                      <Confirm testId={`button-stop-watch-${w.id}`} danger label="Stop" confirmLabel="Stop watch" onConfirm={() => void act.run({ action: "watch_stop", payload: { id: w.id } })} />
                    </div>
                    <SourcePicker single testId={`picker-watch-source-${w.id}`} sources={sourcesOf(view)} filterDate={today} value={u.source} onChange={v => setUpd({ ...upd, [w.id]: { ...u, source: v } })} />
                  </div>
                )}
              </article>
            );
          })}
        </div>
      </Panel>
    </div>
  );
}
