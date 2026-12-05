import { useState, type ReactNode } from "react";
import { AlertTriangle } from "lucide-react";
import type { Source } from "./lib";

export const inputCls = "w-full rounded-lg border border-border bg-card px-3 py-2 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 disabled:opacity-60";
export const btn = "inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg px-3 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50";
export const btnPrimary = `${btn} bg-primary text-primary-foreground hover:opacity-90`;
export const btnGhost = `${btn} border border-border bg-card hover:bg-secondary`;
export const btnDanger = `${btn} border border-destructive/40 text-destructive hover:bg-destructive/10`;

export function Panel({ title, hint, children, aside }: { title: string; hint?: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="rounded-2xl border border-card-border bg-card p-4 sm:p-5">
      <header className="mb-4 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="font-display text-base font-extrabold">{title}</h2>
          {hint && <p className="mt-0.5 max-w-prose text-xs text-muted-foreground">{hint}</p>}
        </div>
        {aside}
      </header>
      {children}
    </section>
  );
}
export function Field({ label, children, note }: { label: string; children: ReactNode; note?: string }) {
  return (
    <label className="block space-y-1">
      <span className="text-xs font-semibold text-foreground/80">{label}</span>
      {children}
      {note && <span className="block text-[11px] text-muted-foreground">{note}</span>}
    </label>
  );
}
export function ErrorLine({ error }: { error: string | null }) {
  if (!error) return null;
  return <p role="alert" data-testid="text-form-error" className="flex items-start gap-1.5 rounded-lg bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />{error}</p>;
}
export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">{children}</p>;
}
const tone: Record<string, string> = {
  draft: "bg-secondary text-secondary-foreground", proposed: "bg-secondary text-secondary-foreground",
  approved: "bg-primary/15 text-primary", active: "bg-primary/15 text-primary", awaiting_owner: "bg-accent/25 text-accent-foreground",
  delivery_recorded: "bg-primary text-primary-foreground", resolved: "bg-primary text-primary-foreground", recovered: "bg-primary text-primary-foreground", decided: "bg-primary text-primary-foreground",
  cancelled: "bg-muted text-muted-foreground line-through", stopped: "bg-muted text-muted-foreground", expired: "bg-muted text-muted-foreground",
  loss: "bg-destructive/15 text-destructive", profit: "bg-primary/15 text-primary", unreviewed: "bg-accent/20 text-accent-foreground",
};
export function Pill({ s, label }: { s: string; label?: string }) {
  return <span className={`font-mono-ui inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${tone[s] ?? "bg-muted"}`}>{label ?? s.replace(/_/g, " ")}</span>;
}

/** Inline two-step confirmation; never deletes/changes on first click. */
export function Confirm({ label, confirmLabel, onConfirm, danger, disabled, testId }: { label: string; confirmLabel: string; onConfirm: () => void; danger?: boolean; disabled?: boolean; testId: string }) {
  const [ask, setAsk] = useState(false);
  if (!ask) return <button type="button" data-testid={testId} disabled={disabled} className={danger ? btnDanger : btnGhost} onClick={() => setAsk(true)}>{label}</button>;
  return (
    <span className="inline-flex items-center gap-1 rounded-lg bg-secondary p-1">
      <button type="button" data-testid={`${testId}-confirm`} className={danger ? `${btn} bg-destructive text-destructive-foreground` : btnPrimary} onClick={() => { setAsk(false); onConfirm(); }}>{confirmLabel}</button>
      <button type="button" className={btnGhost} onClick={() => setAsk(false)}>Keep</button>
    </span>
  );
}

/** Multi/single source picker showing titles, dates and short IDs. */
export function SourcePicker({ sources, value, onChange, single, filterDate, testId }: { sources: Source[]; value: string[]; onChange: (v: string[]) => void; single?: boolean; filterDate?: string; testId: string }) {
  const list = sources.filter(s => s.reviewed && (!filterDate || s.date === filterDate));
  if (!list.length) return <p className="rounded-lg border border-dashed border-border px-3 py-2 text-xs text-muted-foreground">No reviewed evidence{filterDate ? ` dated ${filterDate}` : ""}. Add and review a business record or manager report first.</p>;
  return (
    <div data-testid={testId} className="max-h-44 space-y-1 overflow-y-auto rounded-lg border border-border bg-background/60 p-1.5">
      {list.map(s => {
        const on = value.includes(s.id);
        return (
          <label key={s.id} className={`flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-xs ${on ? "bg-primary/10" : "hover:bg-secondary"}`}>
            <input type={single ? "radio" : "checkbox"} checked={on} onChange={() => onChange(single ? [s.id] : on ? value.filter(x => x !== s.id) : [...value, s.id].slice(0, 20))} />
            <span className="min-w-0 flex-1 truncate font-medium">{s.title}</span>
            <span className="font-mono-ui shrink-0 text-[10px] text-muted-foreground">{s.kind} · {s.date} · {s.id.slice(0, 8)}</span>
          </label>
        );
      })}
    </div>
  );
}
