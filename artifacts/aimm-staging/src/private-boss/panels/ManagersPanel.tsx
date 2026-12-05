import { useState, type FormEvent } from "react";
import type { BossView } from "../hooks";
import { ROLES, ROLE_LABEL, useRun, type Role } from "../lib";
import { Confirm, Empty, ErrorLine, Field, Panel, Pill, btnGhost, btnPrimary, inputCls } from "../ui";

type Draft = { id?: string; name: string; role: Role; phone: string; consent: boolean };

export function ManagersPanel({ view, ownerId }: { view: BossView; ownerId: string }) {
  const free = ROLES.filter(r => !view.managers.some(m => m.role === r));
  const blank = (): Draft => ({ name: "", role: free[0] ?? "finance", phone: "", consent: false });
  const [d, setD] = useState<Draft>(blank);
  const { run, error, pending } = useRun(ownerId);
  const del = useRun(ownerId);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (await run({ action: "manager_save", payload: { ...(d.id ? { id: d.id } : {}), name: d.name, role: d.role, phone: d.phone.trim(), consent: d.consent } }))
      setD({ ...blank(), role: free.filter(r => r !== d.role)[0] ?? "finance" });
  };
  return (
    <Panel title="Department managers" hint="One manager per department. Without consent, Boss prepares no requests and open drafts and watches stop.">
      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <div className="space-y-2">
          {ROLES.map(role => {
            const m = view.managers.find(x => x.role === role);
            return (
              <div key={role} data-testid={`row-manager-${role}`} className="flex flex-wrap items-center gap-3 rounded-xl border border-border px-3 py-2.5">
                <span className="font-mono-ui w-24 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">{ROLE_LABEL[role]}</span>
                {m ? <>
                  <span className="flex-1 font-semibold">{m.name}{m.phone && <span className="block font-mono-ui text-xs font-normal text-muted-foreground">{m.phone}</span>}</span>
                  <Pill s={m.consent ? "approved" : "stopped"} label={m.consent ? "consented" : "no consent"} />
                  <button className={btnGhost} data-testid={`button-edit-manager-${m.id}`} onClick={() => setD({ id: m.id, name: m.name, role: m.role, phone: m.phone, consent: m.consent })}>Edit</button>
                  <Confirm testId={`button-delete-manager-${m.id}`} danger label="Delete" confirmLabel="Delete manager" disabled={del.pending} onConfirm={() => void del.run({ action: "manager_delete", payload: { id: m.id } })} />
                </> : <span className="flex-1 text-sm text-muted-foreground">Unassigned</span>}
              </div>
            );
          })}
          <ErrorLine error={del.error} />
        </div>
        <form onSubmit={submit} className="space-y-3 rounded-xl bg-secondary/60 p-3">
          <p className="text-sm font-bold">{d.id ? "Edit manager" : "Add manager"}</p>
          {!d.id && !free.length ? <Empty>All five departments are assigned.</Empty> : <>
            <Field label="Name"><input className={inputCls} value={d.name} maxLength={160} onChange={e => setD({ ...d, name: e.target.value })} data-testid="input-manager-name" /></Field>
            <Field label="Phone (optional, +country code)"><input type="tel" className={inputCls} value={d.phone} maxLength={16} onChange={e => setD({ ...d, phone: e.target.value, consent: false })} data-testid="input-manager-phone" /></Field>
            <Field label="Department">
              <select className={inputCls} value={d.role} onChange={e => setD({ ...d, role: e.target.value as Role })} data-testid="select-manager-role">
                {ROLES.filter(r => r === d.role || free.includes(r)).map(r => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
              </select>
            </Field>
            <label className="flex items-start gap-2 text-xs"><input type="checkbox" checked={d.consent} onChange={e => setD({ ...d, consent: e.target.checked })} data-testid="checkbox-manager-consent" />The manager has agreed to receive AI-assisted report requests from this business.</label>
            <div className="flex gap-2">
              <button className={btnPrimary} disabled={pending} data-testid="button-save-manager">{pending ? "Saving…" : "Save"}</button>
              {d.id && <button type="button" className={btnGhost} onClick={() => setD(blank())}>Cancel edit</button>}
            </div>
          </>}
          <ErrorLine error={error} />
        </form>
      </div>
    </Panel>
  );
}
