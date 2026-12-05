import { useState, type FormEvent } from "react";
import type { BossView } from "../hooks";
import { fmtIST, managerName, sourcesOf, todayIST, useRun } from "../lib";
import { Confirm, Empty, ErrorLine, Field, Panel, Pill, SourcePicker, btnGhost, btnPrimary, inputCls } from "../ui";

export function OutboxPanel({ view, ownerId }: { view: BossView; ownerId: string }) {
  const consenting = view.managers.filter(m => m.consent);
  const blank = () => ({ managerId: consenting[0]?.id ?? "", kind: "explanation" as "explanation" | "recovery", text: "", evidenceIds: [] as string[] });
  const [f, setF] = useState(blank);
  const make = useRun(ownerId), act = useRun(ownerId);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!f.managerId) return;
    if (await make.run({ action: "action_create", payload: { ...f, date: todayIST() } })) setF(blank());
  };
  const rows = [...view.actions].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return (
    <div className="grid gap-4 xl:grid-cols-[360px_1fr]">
      <Panel title="Draft a message" hint="Ask a manager for an explanation or recovery step, citing reviewed evidence. Drafts need your approval.">
        {!consenting.length ? <Empty>No consenting manager yet.</Empty> : (
          <form onSubmit={submit} className="space-y-3">
            <Field label="To"><select className={inputCls} value={f.managerId} onChange={e => setF({ ...f, managerId: e.target.value })} data-testid="select-action-manager">{consenting.map(m => <option key={m.id} value={m.id}>{managerName(view, m.id)}</option>)}</select></Field>
            <Field label="Kind"><select className={inputCls} value={f.kind} onChange={e => setF({ ...f, kind: e.target.value as "explanation" | "recovery" })} data-testid="select-action-kind"><option value="explanation">Explanation request</option><option value="recovery">Recovery request</option></select></Field>
            <Field label="Message"><textarea rows={4} className={inputCls} value={f.text} maxLength={12000} onChange={e => setF({ ...f, text: e.target.value })} data-testid="input-action-text" /></Field>
            <Field label="Evidence"><SourcePicker testId="picker-action-evidence" sources={sourcesOf(view)} value={f.evidenceIds} onChange={v => setF({ ...f, evidenceIds: v })} /></Field>
            <button className={btnPrimary} disabled={make.pending || !f.evidenceIds.length} data-testid="button-create-action">{make.pending ? "Saving…" : "Save draft"}</button>
            <ErrorLine error={make.error} />
          </form>
        )}
      </Panel>
      <Panel title="Outbox" hint="This app does not send messages. After you approve a draft, send it yourself (WhatsApp, phone, in person), then record that you delivered it.">
        <ErrorLine error={act.error} />
        <div className="mt-2 space-y-2">
          {!rows.length ? <Empty>No drafts. Scheduled requests appear here when the schedule is on.</Empty> : rows.map(a => (
            <article key={a.id} data-testid={`card-action-${a.id}`} className="rounded-xl border border-border p-3">
              <div className="flex flex-wrap items-center gap-2">
                <Pill s={a.status} /><span className="font-mono-ui text-[10px] uppercase text-muted-foreground">{a.kind.replace(/_/g, " ")}</span>
                <b className="flex-1 text-sm">{managerName(view, a.managerId)}</b>
                <span className="font-mono-ui text-[10px] text-muted-foreground">{a.date}</span>
              </div>
              <p className="mt-1 whitespace-pre-wrap text-sm">{a.text}</p>
              <p className="font-mono-ui mt-1 text-[10px] text-muted-foreground">Created {fmtIST(a.createdAt)}{a.approvedAt && ` · approved ${fmtIST(a.approvedAt)}`}{a.deliveredAt && ` · manual delivery recorded ${fmtIST(a.deliveredAt)}`}{a.evidenceIds.length > 0 && ` · ${a.evidenceIds.length} source(s)`}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {a.status === "draft" && <button className={btnPrimary} disabled={act.pending} data-testid={`button-approve-action-${a.id}`} onClick={() => void act.run({ action: "action_approve", payload: { id: a.id } })}>Approve</button>}
                {a.status === "approved" && <>
                  <button className={btnGhost} data-testid={`button-copy-action-${a.id}`} onClick={() => void navigator.clipboard?.writeText(a.text)}>Copy text</button>
                  <Confirm testId={`button-delivery-action-${a.id}`} label="I delivered this myself" confirmLabel="Confirm manual delivery" onConfirm={() => void act.run({ action: "action_delivery", payload: { id: a.id, confirmedManually: true } })} />
                </>}
                {(a.status === "draft" || a.status === "approved") && <Confirm testId={`button-cancel-action-${a.id}`} danger label="Cancel" confirmLabel="Cancel draft" onConfirm={() => void act.run({ action: "action_cancel", payload: { id: a.id } })} />}
              </div>
            </article>
          ))}
        </div>
      </Panel>
    </div>
  );
}
