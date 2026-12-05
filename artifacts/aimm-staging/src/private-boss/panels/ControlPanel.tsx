import { useState, type FormEvent } from "react";
import type { BossView } from "../hooks";
import { fmtIST, useRun } from "../lib";
import { Confirm, Empty, ErrorLine, Field, Panel, Pill, btnGhost, btnPrimary, inputCls } from "../ui";

export function ControlPanel({ view, ownerId }: { view: BossView; ownerId: string }) {
  const stop = useRun(ownerId), tick = useRun(ownerId), vault = useRun(ownerId), vdel = useRun(ownerId);
  const [v, setV] = useState({ sieKey: "", model: "", pin: "" });
  const [vaultMsg, setVaultMsg] = useState("");
  const saveVault = async (e: FormEvent) => {
    e.preventDefault(); setVaultMsg("");
    const ok = await vault.run({ action: "vault_save", payload: v });
    setV({ sieKey: "", model: "", pin: "" }); // never keep secrets in memory after submit
    if (ok) setVaultMsg("Stored encrypted on the server. Values are not shown again.");
  };
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <div className="space-y-4">
        <Panel title="Emergency stop" hint="Turns the schedule off, stops every active watch and cancels all open drafts and approved actions.">
          <div className="flex flex-wrap gap-2">
            <Confirm testId="button-emergency-stop" danger label="Emergency stop" confirmLabel="Stop everything now" disabled={stop.pending} onConfirm={() => void stop.run({ action: "stop", payload: {} })} />
            <button className={btnGhost} disabled={tick.pending} data-testid="button-run-clock" onClick={() => void tick.run({ action: "tick", payload: {} })}>Run schedule check now</button>
          </div>
          <div className="mt-2"><ErrorLine error={stop.error ?? tick.error} /></div>
        </Panel>
        <Panel title="AI provider vault" hint={view.ai.reason}>
          <div className="mb-3 flex flex-wrap gap-2 text-xs">
            <Pill s={view.ai.enabled ? "approved" : "stopped"} label={view.ai.enabled ? "AI on" : "AI off"} />
            <Pill s={view.ai.configured ? "approved" : "draft"} label={view.ai.configured ? "key stored" : "no key"} />
            <Pill s={view.ai.pinConfigured ? "approved" : "draft"} label={view.ai.pinConfigured ? "pin set" : "no pin"} />
            {view.ai.model && <span className="font-mono-ui text-muted-foreground">model: {view.ai.model}</span>}
          </div>
          <form onSubmit={saveVault} className="grid gap-2 sm:grid-cols-3" autoComplete="off">
            <Field label="SIE key"><input type="password" autoComplete="new-password" className={inputCls} value={v.sieKey} onChange={e => setV({ ...v, sieKey: e.target.value })} data-testid="input-vault-key" /></Field>
            <Field label="Model"><input type="password" autoComplete="off" className={inputCls} value={v.model} onChange={e => setV({ ...v, model: e.target.value })} data-testid="input-vault-model" /></Field>
            <Field label="PIN (4–8 digits)"><input type="password" inputMode="numeric" autoComplete="new-password" className={inputCls} value={v.pin} onChange={e => setV({ ...v, pin: e.target.value })} data-testid="input-vault-pin" /></Field>
            <div className="flex flex-wrap items-center gap-2 sm:col-span-3">
              <button className={btnPrimary} disabled={vault.pending} data-testid="button-save-vault">Save to vault</button>
              {view.ai.configured && <Confirm testId="button-delete-vault" danger label="Delete stored key" confirmLabel="Delete key and PIN" onConfirm={() => void vdel.run({ action: "vault_delete", payload: { confirmed: true } })} />}
              {vaultMsg && <span className="text-xs text-primary">{vaultMsg}</span>}
            </div>
          </form>
          <p className="mt-2 text-[11px] text-muted-foreground">Saving or deleting the key turns AI off. Saving does not test or call the provider. No fallback model exists. Calling and FraudGuard stay off in staging.</p>
          <div className="mt-2"><ErrorLine error={vault.error ?? vdel.error} /></div>
        </Panel>
      </div>
      <Panel title="Audit log" hint={`Revision ${view.revision}. Newest first.`}>
        {!view.audit.length ? <Empty>No activity yet.</Empty> : (
          <ol className="max-h-[560px] space-y-1 overflow-y-auto" data-testid="list-audit">
            {[...view.audit].reverse().slice(0, 300).map(a => (
              <li key={a.id} className="font-mono-ui flex gap-3 border-b border-border py-1.5 text-[11px]">
                <span className="w-44 shrink-0 text-muted-foreground">{fmtIST(a.at)}</span>
                <span className="flex-1 font-semibold">{a.action.replace(/_/g, " ")}</span>
                <span className="text-muted-foreground">{a.entityId.slice(0, 8)}</span>
              </li>
            ))}
          </ol>
        )}
      </Panel>
    </div>
  );
}
