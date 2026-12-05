import { useState, type FormEvent } from "react";
import type { BossView } from "../hooks";
import { browserZone, fmtIST, localToISO, managerName, sourcesOf, useRun } from "../lib";
import { Confirm, Empty, ErrorLine, Field, Panel, Pill, SourcePicker, btnPrimary, inputCls } from "../ui";

export function PlansPanel({ view, ownerId }: { view: BossView; ownerId: string }) {
  const blank = () => ({ managerId: view.managers[0]?.id ?? "", issue: "", explanation: "", proposal: "", evidenceIds: [] as string[], deadline: "" });
  const [f, setF] = useState(blank);
  const make = useRun(ownerId), act = useRun(ownerId);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const deadline = localToISO(f.deadline);
    if (!deadline) { make.setError("Choose a review deadline."); return; }
    if (await make.run({ action: "plan_save", payload: { ...f, deadline } })) setF(blank());
  };
  return (
    <div className="grid gap-4 xl:grid-cols-[380px_1fr]">
      <Panel title="Propose an action plan" hint="Issue, explanation and proposed solution, backed by reviewed evidence and a deadline. You approve, then mark resolved.">
        {!view.managers.length ? <Empty>Add a manager first.</Empty> : (
          <form onSubmit={submit} className="space-y-3">
            <Field label="Owning manager"><select className={inputCls} value={f.managerId} onChange={e => setF({ ...f, managerId: e.target.value })} data-testid="select-plan-manager">{view.managers.map(m => <option key={m.id} value={m.id}>{managerName(view, m.id)}</option>)}</select></Field>
            <Field label="Issue"><textarea rows={2} className={inputCls} value={f.issue} onChange={e => setF({ ...f, issue: e.target.value })} data-testid="input-plan-issue" /></Field>
            <Field label="Explanation"><textarea rows={3} className={inputCls} value={f.explanation} onChange={e => setF({ ...f, explanation: e.target.value })} data-testid="input-plan-explanation" /></Field>
            <Field label="Proposed solution"><textarea rows={3} className={inputCls} value={f.proposal} onChange={e => setF({ ...f, proposal: e.target.value })} data-testid="input-plan-proposal" /></Field>
            <Field label="Evidence"><SourcePicker testId="picker-plan-evidence" sources={sourcesOf(view)} value={f.evidenceIds} onChange={v => setF({ ...f, evidenceIds: v })} /></Field>
            <Field label="Review deadline" note={`Entered in your browser time zone (${browserZone}); shown in IST.`}><input type="datetime-local" className={inputCls} value={f.deadline} onChange={e => setF({ ...f, deadline: e.target.value })} data-testid="input-plan-deadline" /></Field>
            <button className={btnPrimary} disabled={make.pending || !f.evidenceIds.length} data-testid="button-save-plan">{make.pending ? "Saving…" : "Propose plan"}</button>
            <ErrorLine error={make.error} />
          </form>
        )}
      </Panel>
      <Panel title="Plans">
        <ErrorLine error={act.error} />
        <div className="mt-2 space-y-2">
          {!view.plans.length ? <Empty>No plans proposed.</Empty> : [...view.plans].reverse().map(p => (
            <article key={p.id} data-testid={`card-plan-${p.id}`} className="rounded-xl border border-border p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2"><Pill s={p.status} /><b className="flex-1">{managerName(view, p.managerId)}</b><span className="font-mono-ui text-[10px] text-muted-foreground">due {fmtIST(p.deadline)}</span></div>
              <dl className="mt-2 grid gap-1 text-xs"><dt className="font-bold">Issue</dt><dd className="whitespace-pre-wrap">{p.issue}</dd><dt className="font-bold">Explanation</dt><dd className="whitespace-pre-wrap">{p.explanation}</dd><dt className="font-bold">Proposal</dt><dd className="whitespace-pre-wrap">{p.proposal}</dd></dl>
              <p className="font-mono-ui mt-1 text-[10px] text-muted-foreground">{p.evidenceIds.length} source(s): {p.evidenceIds.map(i => i.slice(0, 8)).join(", ")}</p>
              <div className="mt-2 flex gap-2">
                {p.status === "proposed" && <Confirm testId={`button-approve-plan-${p.id}`} label="Approve" confirmLabel="Approve plan" onConfirm={() => void act.run({ action: "plan_approve", payload: { id: p.id } })} />}
                {p.status === "approved" && <Confirm testId={`button-resolve-plan-${p.id}`} label="Mark resolved" confirmLabel="Confirm resolved" onConfirm={() => void act.run({ action: "plan_resolve", payload: { id: p.id } })} />}
              </div>
            </article>
          ))}
        </div>
      </Panel>
    </div>
  );
}
