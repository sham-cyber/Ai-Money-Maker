import { useEffect, useState, type FormEvent } from "react";
import type { BossView } from "../hooks";
import { DAYS, useRun } from "../lib";
import { ErrorLine, Field, Panel, btnPrimary, inputCls } from "../ui";

export function SettingsPanel({ view, ownerId }: { view: BossView; ownerId: string }) {
  const [s, setS] = useState(view.settings);
  const [saved, setSaved] = useState(false);
  const { run, error, pending } = useRun(ownerId);
  useEffect(() => { setS(view.settings); }, [view.revision]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async (e: FormEvent) => {
    e.preventDefault(); setSaved(false);
    if (await run({ action: "settings", payload: s })) setSaved(true);
  };
  return (
    <Panel title="Business settings" hint="Core keeps Boss output concise. Royal gives fuller briefs. Both modes apply the same evidence, consent and approval guards.">
      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
        <Field label="Business name"><input data-testid="input-business-name" className={inputCls} value={s.businessName} maxLength={160} onChange={e => setS({ ...s, businessName: e.target.value })} /></Field>
        <Field label="Boss mode">
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-secondary p-1">
            {(["core", "royal"] as const).map(m => (
              <button key={m} type="button" data-testid={`button-mode-${m}`} onClick={() => setS({ ...s, mode: m })}
                className={`rounded-md py-1.5 text-sm font-bold capitalize ${s.mode === m ? "bg-card shadow-sm" : "text-muted-foreground"}`}>{m}</button>
            ))}
          </div>
        </Field>
        <Field label="Working days (IST)">
          <div className="flex flex-wrap gap-1">
            {DAYS.map((d, i) => {
              const on = s.workingDays.includes(i);
              return <button key={d} type="button" data-testid={`button-day-${i}`} onClick={() => setS({ ...s, workingDays: on ? s.workingDays.filter(x => x !== i) : [...s.workingDays, i].sort() })}
                className={`h-8 w-11 rounded-md border text-xs font-semibold ${on ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card"}`}>{d}</button>;
            })}
          </div>
        </Field>
        <div className="grid grid-cols-3 gap-2">
          <Field label="Start hour"><input type="number" min={0} max={23} className={inputCls} value={s.startHour} onChange={e => setS({ ...s, startHour: Number(e.target.value) })} data-testid="input-start-hour" /></Field>
          <Field label="End hour"><input type="number" min={1} max={24} className={inputCls} value={s.endHour} onChange={e => setS({ ...s, endHour: Number(e.target.value) })} data-testid="input-end-hour" /></Field>
          <Field label="Sales cycles"><input type="number" min={1} max={6} className={inputCls} value={s.maxSalesCycles} onChange={e => setS({ ...s, maxSalesCycles: Number(e.target.value) })} data-testid="input-max-cycles" /></Field>
        </div>
        <Field label="Daily AI request cap (0–10)" note="0 means no AI spend is approved. The operator gate must also be open before any model runs.">
          <input type="number" min={0} max={10} className={inputCls} value={s.dailyAiRequestCap} onChange={e => setS({ ...s, dailyAiRequestCap: Math.max(0, Math.min(10, Math.trunc(Number(e.target.value) || 0))) })} data-testid="input-ai-cap" />
        </Field>
        <label className="flex items-start gap-2 rounded-lg border border-border p-3 text-sm sm:col-span-2">
          <input type="checkbox" className="mt-0.5" data-testid="checkbox-scheduling" checked={s.schedulingEnabled} onChange={e => setS({ ...s, schedulingEnabled: e.target.checked })} />
          <span><b>Enable schedule.</b> At 10:00 IST on working days, Boss prepares daily report request drafts for consenting managers, and a reminder draft 15 minutes after a recorded delivery with no report. Drafts only; nothing is sent by the app.</span>
        </label>
        <div className="flex items-center gap-3 sm:col-span-2">
          <button className={btnPrimary} disabled={pending} data-testid="button-save-settings">{pending ? "Saving…" : "Save settings"}</button>
          {saved && <span className="text-xs text-primary">Saved.</span>}
        </div>
        <div className="sm:col-span-2"><ErrorLine error={error} /></div>
      </form>
    </Panel>
  );
}
