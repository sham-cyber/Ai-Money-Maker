import { useState } from "react";
import { useBossCommand, type BossCommand, type BossView } from "./hooks";

export const ROLES = ["finance", "sales", "hr", "production", "marketing"] as const;
export type Role = (typeof ROLES)[number];
export const ROLE_LABEL: Record<Role, string> = {
  finance: "Finance", sales: "Sales", hr: "HR", production: "Production", marketing: "Marketing",
};
export const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const istDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" });
const istTime = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2 });

export const todayIST = () => istDay.format(new Date());
export const fmtIST = (iso: string | null | undefined) => (iso ? `${istTime.format(new Date(iso))} IST` : "—");
export const fmtINR = (minor: number) => inr.format(minor / 100);
export const browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

/** Parse a rupee string into integer paise. Returns null when invalid; never invents a value. */
export function rupeesToPaise(raw: string): number | null {
  const s = raw.replace(/,/g, "").trim();
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const [whole, frac = ""] = s.split(".");
  const paise = Number(whole) * 100 + Number((frac + "00").slice(0, 2));
  return Number.isSafeInteger(paise) && paise <= 1e12 ? paise : null;
}
/** datetime-local (browser zone) -> ISO with offset. */
export function localToISO(v: string): string | null {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export type Source = { id: string; title: string; date: string; kind: "record" | "report"; reviewed: boolean };
export function sourcesOf(view: BossView): Source[] {
  const mgr = (id: string) => view.managers.find(m => m.id === id);
  return [
    ...view.records.map(r => ({ id: r.id, title: r.title, date: r.date, kind: "record" as const, reviewed: r.reviewed })),
    ...view.reports.map(r => {
      const m = mgr(r.managerId);
      return { id: r.id, title: `${m ? ROLE_LABEL[m.role] : "Manager"} report · ${m?.name ?? "removed"} · rev ${r.createdAt.slice(11, 16)}Z`, date: r.date, kind: "report" as const, reviewed: r.reviewed };
    }),
  ].sort((a, b) => b.date.localeCompare(a.date));
}
export const managerName = (view: BossView, id: string) => {
  const m = view.managers.find(x => x.id === id);
  return m ? `${m.name} (${ROLE_LABEL[m.role]})` : "Unknown manager";
};

/** Wrap a command with per-form error/pending state. Returns true on success. */
export function useRun(ownerId: string) {
  const cmd = useBossCommand(ownerId);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const run = async (c: BossCommand) => {
    setError(null); setPending(true);
    try { await cmd.mutateAsync(c); return true; }
    catch (e) { setError(e instanceof Error ? e.message : "Command failed."); return false; }
    finally { setPending(false); }
  };
  return { run, error, setError, pending };
}
