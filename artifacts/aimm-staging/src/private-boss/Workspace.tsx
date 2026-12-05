import { useState } from "react";
import { useClerk, useUser } from "@clerk/react";
import { LogOut, RefreshCw, ShieldCheck } from "lucide-react";
import { useBossCommand, useBossWorkspace, type BossView } from "./hooks";
import { fmtINR, ROLE_LABEL } from "./lib";
import { ErrorLine, Pill, btnGhost, btnPrimary } from "./ui";
import { SettingsPanel } from "./panels/SettingsPanel";
import { ManagersPanel } from "./panels/ManagersPanel";
import { EvidencePanel } from "./panels/EvidencePanel";
import { SearchPanel } from "./panels/SearchPanel";
import { OutboxPanel } from "./panels/OutboxPanel";
import { FinancePanel } from "./panels/FinancePanel";
import { PlansPanel } from "./panels/PlansPanel";
import { SalesPanel } from "./panels/SalesPanel";
import { ControlPanel } from "./panels/ControlPanel";
import { AnalysisPanel } from "./panels/AnalysisPanel";
import { CompanyAssistantPanel } from "./panels/CompanyAssistantPanel";

const TABS = [
  ["intake", "Company assistant"], ["today", "Today"], ["team", "Managers"], ["evidence", "Evidence"], ["analysis", "Analysis"], ["outbox", "Outbox"],
  ["finance", "Finance"], ["plans", "Plans"], ["sales", "Sales watch"], ["control", "Control"], ["settings", "Settings"],
] as const;
type Tab = (typeof TABS)[number][0];

export function StatusBanner() {
  return (
    <div className="border-b border-sidebar-border bg-sidebar px-4 py-2 text-[11px] leading-relaxed text-sidebar-foreground/85" data-testid="banner-status">
      <ShieldCheck className="mr-1 inline h-3.5 w-3.5 text-sidebar-primary" />
      Protected Boss workspace: separate storage, real private sign-ins. The old test desk stays separate and synthetic. AI runs only when the operator gate is approved and you turn it on with your PIN; phone calling and FraudGuard are off; no business messages are sent by the app.
    </div>
  );
}

export function Workspace({ basePath }: { basePath: string }) {
  const { user } = useUser();
  const ownerId = user?.id ?? "";
  const q = useBossWorkspace(ownerId);
  const stop = useBossCommand(ownerId);
  const { signOut } = useClerk();
  const [tab, setTab] = useState<Tab>("intake");
  const [signOutError, setSignOutError] = useState<string | null>(null);

  const doSignOut = async () => {
    setSignOutError(null);
    try { await stop.mutateAsync({ action: "stop", payload: {} }); }
    catch (e) { setSignOutError(`Sign-out blocked: emergency stop failed (${e instanceof Error ? e.message : "unknown"}). Retry so no draft stays open.`); return; }
    await signOut({ redirectUrl: `${basePath}/` });
  };
  const view = q.data;
  return (
    <div className="min-h-[100dvh] bg-background">
      <StatusBanner />
      <header className="sticky top-0 z-20 border-b border-border bg-background/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-3 px-4 py-3">
          <div className="flex-1">
            <p className="font-mono-ui text-[10px] font-bold uppercase tracking-[.18em] text-accent">Boss · {view?.settings.mode ?? "…"}</p>
            <h1 className="font-display text-lg font-extrabold" data-testid="text-business-name">{view?.settings.businessName ?? "Loading business"}</h1>
          </div>
          <span className="hidden text-xs text-muted-foreground sm:inline">{user?.primaryEmailAddress?.emailAddress}</span>
          <button className={btnGhost} onClick={() => void q.refetch()} data-testid="button-refresh"><RefreshCw className={`h-4 w-4 ${q.isFetching ? "animate-spin" : ""}`} /></button>
          <button className={btnGhost} disabled={stop.isPending} onClick={() => void doSignOut()} data-testid="button-sign-out"><LogOut className="h-4 w-4" />{stop.isPending ? "Stopping…" : "Stop & sign out"}</button>
        </div>
        <nav className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-4 pb-2">
          {TABS.map(([k, l]) => (
            <button key={k} data-testid={`tab-${k}`} onClick={() => setTab(k)} className={`shrink-0 rounded-lg px-3 py-1.5 text-sm font-semibold ${tab === k ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-secondary"}`}>{l}</button>
          ))}
        </nav>
      </header>
      <main className="page-enter mx-auto max-w-7xl space-y-4 px-4 py-5">
        <ErrorLine error={signOutError} />
        {q.isLoading || !ownerId ? (
          <div className="grid gap-3 md:grid-cols-4">{[0, 1, 2, 3].map(i => <div key={i} className="h-24 animate-pulse rounded-2xl bg-muted" />)}<div className="h-64 animate-pulse rounded-2xl bg-muted md:col-span-4" /></div>
        ) : q.isError || !view ? (
          <div className="rounded-2xl border border-destructive/30 bg-card p-6">
            <ErrorLine error={(q.error as Error | null)?.message ?? "Workspace could not load."} />
            <button className={`${btnPrimary} mt-3`} onClick={() => void q.refetch()} data-testid="button-retry">Retry</button>
          </div>
        ) : (
          <>
            {tab === "intake" && <CompanyAssistantPanel view={view} ownerId={ownerId} />}
            {tab === "today" && <Today view={view} go={setTab} />}
            {tab === "today" && <SearchPanel />}
            {tab === "team" && <ManagersPanel view={view} ownerId={ownerId} />}
            {tab === "evidence" && <><SearchPanel /><EvidencePanel view={view} ownerId={ownerId} /></>}
            {tab === "analysis" && <AnalysisPanel view={view} ownerId={ownerId} />}
            {tab === "outbox" && <OutboxPanel view={view} ownerId={ownerId} />}
            {tab === "finance" && <FinancePanel view={view} ownerId={ownerId} />}
            {tab === "plans" && <PlansPanel view={view} ownerId={ownerId} />}
            {tab === "sales" && <SalesPanel view={view} ownerId={ownerId} />}
            {tab === "control" && <ControlPanel view={view} ownerId={ownerId} />}
            {tab === "settings" && <SettingsPanel view={view} ownerId={ownerId} />}
          </>
        )}
      </main>
    </div>
  );
}

function Today({ view, go }: { view: BossView; go: (t: Tab) => void }) {
  const drafts = view.actions.filter(a => a.status === "draft").length;
  const approved = view.actions.filter(a => a.status === "approved").length;
  const awaiting = view.briefs.filter(b => b.status === "awaiting_owner").length + view.plans.filter(p => p.status === "proposed").length;
  const latest = [...view.finances].reverse().sort((a, b) => b.date.localeCompare(a.date))[0];
  const net = latest ? latest.revenueMinor - latest.costsMinor : 0;
  const stats: [string, string, Tab][] = [
    ["Drafts to review", String(drafts), "outbox"], ["Approved, deliver yourself", String(approved), "outbox"],
    ["Decisions waiting", String(awaiting), "plans"],
    ["Latest day", latest ? !latest.reviewed || !latest.costsComplete ? "Unverified figures"
      : net === 0 ? "Reported break-even" : `${net < 0 ? "Reported loss" : "Reported profit"} ${fmtINR(Math.abs(net))}` : "No figures", "finance"],
  ];
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {stats.map(([l, v, t]) => (
          <button key={l} onClick={() => go(t)} data-testid={`stat-${t}-${l.length}`} className="rounded-2xl border border-card-border bg-card p-4 text-left transition hover:-translate-y-0.5">
            <p className="text-[11px] font-semibold text-muted-foreground">{l}</p>
            <p className={`font-display mt-1 text-xl font-extrabold ${l === "Latest day" && latest?.reviewed && latest.costsComplete && net < 0 ? "text-destructive" : ""}`}>{v}</p>
          </button>
        ))}
      </div>
      <div className="rounded-2xl border border-card-border bg-card p-4">
        <p className="mb-3 text-sm font-bold">Departments</p>
        <div className="grid gap-2 sm:grid-cols-5">
          {(["finance", "sales", "hr", "production", "marketing"] as const).map(r => {
            const m = view.managers.find(x => x.role === r);
            const rep = m && view.reports.some(x => x.managerId === m.id && x.date === new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date()));
            return (
              <button key={r} onClick={() => go(m ? "evidence" : "team")} className="rounded-xl bg-sidebar p-3 text-left text-sidebar-foreground" data-testid={`dept-${r}`}>
                <p className="font-mono-ui text-[10px] uppercase tracking-wider opacity-70">{ROLE_LABEL[r]}</p>
                <p className="mt-0.5 truncate text-sm font-bold">{m?.name ?? "Unassigned"}</p>
                <div className="mt-1.5">{m ? <Pill s={rep ? "resolved" : m.consent ? "draft" : "stopped"} label={rep ? "reported today" : m.consent ? "awaiting report" : "no consent"} /> : <Pill s="expired" label="assign" />}</div>
              </button>
            );
          })}
        </div>
      </div>
      <p className="text-xs text-muted-foreground">Schedule {view.settings.schedulingEnabled ? "on" : "off"} · {view.settings.startHour}:00–{view.settings.endHour}:00 IST · external delivery {view.externalDelivery} · environment {view.environment.replace("_", " ")}</p>
    </div>
  );
}
