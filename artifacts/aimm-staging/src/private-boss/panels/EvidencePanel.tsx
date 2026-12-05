import { useState, type FormEvent } from "react";
import type { BossView } from "../hooks";
import { ROLES, ROLE_LABEL, managerName, todayIST, useRun, type Role } from "../lib";
import { Confirm, Empty, ErrorLine, Field, Panel, Pill, btnGhost, btnPrimary, inputCls } from "../ui";
import { ReadAloud } from "../ReadAloud";

type Rec = { id?: string; title: string; text: string; date: string; role: Role; reviewed: boolean; attest: boolean };

export function EvidencePanel({ view, ownerId }: { view: BossView; ownerId: string }) {
  const blank = (): Rec => ({ title: "", text: "", date: todayIST(), role: "finance", reviewed: false, attest: false });
  const [r, setR] = useState<Rec>(blank);
  const rec = useRun(ownerId), del = useRun(ownerId);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!r.attest) { rec.setError("Confirm this is a business record, not a policy or training file."); return; }
    const ok = await rec.run({ action: "record_save", payload: { ...(r.id ? { id: r.id } : {}), title: r.title, text: r.text, date: r.date, role: r.role, reviewed: r.reviewed, classification: "business_record", notPolicyOrTraining: true } });
    if (ok) setR(blank());
  };
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <Panel title="Business evidence" hint="Invoices, ledgers, stock counts, sales sheets. Policy documents and training files are never indexed. Only reviewed records can be cited. Cited records are locked; add a correction instead.">
        <form onSubmit={submit} className="space-y-3">
          <div className="grid gap-2 sm:grid-cols-[1fr_140px_130px]">
            <Field label="Title"><input className={inputCls} value={r.title} maxLength={160} onChange={e => setR({ ...r, title: e.target.value })} data-testid="input-record-title" /></Field>
            <Field label="Date"><input type="date" className={inputCls} value={r.date} onChange={e => setR({ ...r, date: e.target.value })} data-testid="input-record-date" /></Field>
            <Field label="Department"><select className={inputCls} value={r.role} onChange={e => setR({ ...r, role: e.target.value as Role })} data-testid="select-record-role">{ROLES.map(x => <option key={x} value={x}>{ROLE_LABEL[x]}</option>)}</select></Field>
          </div>
          <Field label="Record text"><textarea rows={4} className={inputCls} value={r.text} maxLength={12000} onChange={e => setR({ ...r, text: e.target.value })} data-testid="input-record-text" /></Field>
          <label className="flex items-start gap-2 text-xs"><input type="checkbox" checked={r.reviewed} onChange={e => setR({ ...r, reviewed: e.target.checked })} data-testid="checkbox-record-reviewed" />I have reviewed this against the source document.</label>
          <label className="flex items-start gap-2 text-xs"><input type="checkbox" checked={r.attest} onChange={e => setR({ ...r, attest: e.target.checked })} data-testid="checkbox-record-attest" />This is a business record. It is not a policy or training file.</label>
          <div className="flex gap-2">
            <button className={btnPrimary} disabled={rec.pending} data-testid="button-save-record">{rec.pending ? "Saving…" : r.id ? "Update record" : "Save record"}</button>
            {r.id && <button type="button" className={btnGhost} onClick={() => setR(blank())}>Cancel edit</button>}
          </div>
          <ErrorLine error={rec.error} />
        </form>
        <div className="mt-4 space-y-2">
          <ErrorLine error={del.error} />
          {!view.records.length ? <Empty>No business records yet.</Empty> : [...view.records].reverse().map(x => (
            <article key={x.id} data-testid={`card-record-${x.id}`} className="rounded-xl border border-border p-3">
              <div className="flex flex-wrap items-center gap-2">
                <b className="flex-1 text-sm">{x.title}</b>
                <Pill s={x.reviewed ? "approved" : "unreviewed"} label={x.reviewed ? "reviewed" : "unreviewed"} />
                <span className="font-mono-ui text-[10px] text-muted-foreground">{ROLE_LABEL[x.role]} · {x.date} · {x.id.slice(0, 8)}</span>
              </div>
              <p className="mt-1 line-clamp-3 whitespace-pre-wrap text-xs text-muted-foreground">{x.text}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button className={btnGhost} data-testid={`button-edit-record-${x.id}`} onClick={() => setR({ id: x.id, title: x.title, text: x.text, date: x.date, role: x.role, reviewed: x.reviewed, attest: false })}>Edit</button>
                <Confirm testId={`button-delete-record-${x.id}`} danger label="Delete" confirmLabel="Delete record" onConfirm={() => void del.run({ action: "record_delete", payload: { id: x.id } })} />
              </div>
            </article>
          ))}
        </div>
      </Panel>
      <ReportsPanel view={view} ownerId={ownerId} />
    </div>
  );
}

function ReportsPanel({ view, ownerId }: { view: BossView; ownerId: string }) {
  const blank = () => ({ managerId: view.managers[0]?.id ?? "", date: todayIST(), text: "", reviewed: false });
  const [f, setF] = useState(blank);
  const { run, error, pending } = useRun(ownerId);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!f.managerId) return;
    if (await run({ action: "report_save", payload: f })) setF({ ...blank(), managerId: f.managerId });
  };
  const sorted = [...view.reports].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  return (
    <Panel title="Manager reports" hint="Capture what a manager reported. Saving again for the same day appends a new revision, so a cited report is never overwritten.">
      {!view.managers.length ? <Empty>Add a department manager first.</Empty> : (
        <form onSubmit={submit} className="space-y-3">
          <div className="grid gap-2 sm:grid-cols-[1fr_150px]">
            <Field label="Manager"><select className={inputCls} value={f.managerId} onChange={e => setF({ ...f, managerId: e.target.value })} data-testid="select-report-manager">{view.managers.map(m => <option key={m.id} value={m.id}>{m.name} ({ROLE_LABEL[m.role]})</option>)}</select></Field>
            <Field label="Report date"><input type="date" className={inputCls} value={f.date} onChange={e => setF({ ...f, date: e.target.value })} data-testid="input-report-date" /></Field>
          </div>
          <Field label="Report"><textarea rows={4} className={inputCls} value={f.text} maxLength={12000} onChange={e => setF({ ...f, text: e.target.value })} data-testid="input-report-text" /></Field>
          <label className="flex items-start gap-2 text-xs"><input type="checkbox" checked={f.reviewed} onChange={e => setF({ ...f, reviewed: e.target.checked })} data-testid="checkbox-report-reviewed" />Reviewed by owner. Figures checked against what the manager sent.</label>
          <button className={btnPrimary} disabled={pending} data-testid="button-save-report">{pending ? "Saving…" : "Save report revision"}</button>
          <ErrorLine error={error} />
        </form>
      )}
      <div className="mt-4 space-y-2">
        {!sorted.length ? <Empty>No reports captured yet.</Empty> : sorted.map(x => (
          <article key={x.id} data-testid={`card-report-${x.id}`} className="rounded-xl border border-border p-3">
            <div className="flex flex-wrap items-center gap-2">
              <b className="flex-1 text-sm">{managerName(view, x.managerId)}</b>
              <Pill s={x.reviewed ? "approved" : "unreviewed"} label={x.reviewed ? "reviewed" : "unreviewed"} />
              <span className="font-mono-ui text-[10px] text-muted-foreground">{x.date} · {x.id.slice(0, 8)}</span>
            </div>
            <p className="mt-1 whitespace-pre-wrap text-xs text-muted-foreground">{x.text}</p>
            <div className="mt-2 flex gap-2">
              <button className={btnGhost} data-testid={`button-revise-report-${x.id}`} onClick={() => setF({ managerId: x.managerId, date: x.date, text: x.text, reviewed: x.reviewed })}>Revise</button>
              <ReadAloud text={x.text} id={x.id} />
            </div>
          </article>
        ))}
      </div>
    </Panel>
  );
}
