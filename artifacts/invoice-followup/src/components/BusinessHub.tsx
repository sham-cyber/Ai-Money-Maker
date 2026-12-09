import { useEffect, useState, type ElementType } from "react";
import {
  BarChart3,
  Building2,
  Factory,
  Megaphone,
  Phone,
  Recycle,
  Sparkles,
  UserRound,
  WalletCards,
  Users,
} from "lucide-react";
import { Link } from "wouter";
import { localeTag, useLocale } from "@/lib/locale";

type DepartmentItem = {
  key: string;
  label: string;
  href: string;
  icon: ElementType;
};

const departments: DepartmentItem[] = [
  { key: "owner", label: "Owner", href: "/dashboard", icon: UserRound },
  { key: "boss", label: "Supervisor & Boss", href: "/business/boss", icon: Sparkles },
  { key: "finance", label: "Finance", href: "/invoices", icon: WalletCards },
  { key: "marketing", label: "Marketing", href: "/social-inquiries", icon: Megaphone },
  { key: "hr", label: "HR", href: "/business/hr", icon: Users },
  { key: "calling", label: "Calling", href: "/calls", icon: Phone },
  { key: "production", label: "Production", href: "/business/production", icon: Factory },
  { key: "sales", label: "Sales", href: "/business/sales", icon: BarChart3 },
  { key: "scrap", label: "Scrap", href: "/department/scrap", icon: Recycle },
];

function signInTarget(path: string) {
  return `/sign-in?redirect_url=${encodeURIComponent(path)}`;
}

export function BusinessHub({
  publicMode = false,
  active = "owner",
  aiEnabled = false,
  aiEnabledUntil,
  aiTotalUsageSeconds = 0,
  aiCallsRemainingToday,
  aiCallsPerDayLimit,
  aiQuotaResetAt,
  aiHardStopCallsPerDayLimit,
  aiModels = [],
  aiPending = false,
  aiError,
  onToggleAI,
}: {
  publicMode?: boolean;
  active?: string;
  aiEnabled?: boolean;
  aiEnabledUntil?: string | null;
  aiTotalUsageSeconds?: number;
  aiCallsRemainingToday?: number;
  aiCallsPerDayLimit?: number;
  aiQuotaResetAt?: Date | string;
  aiHardStopCallsPerDayLimit?: number;
  aiModels?: string[];
  aiPending?: boolean;
  aiError?: string;
  onToggleAI?: (enabled: boolean) => void;
}) {
  useLocale();
  const [clock, setClock] = useState(() => Date.now());
  useEffect(() => {
    if (publicMode) return;
    const timer = window.setInterval(() => setClock(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [publicMode]);
  const remainingSeconds = aiEnabled && aiEnabledUntil
    ? Math.max(0, Math.ceil((Date.parse(aiEnabledUntil) - clock) / 1000))
    : 0;
  const displayEnabled = aiEnabled && remainingSeconds > 0;
  const countdown = `${Math.floor(remainingSeconds / 60)}:${String(remainingSeconds % 60).padStart(2, "0")}`;
  const quotaResetLabel = aiQuotaResetAt
     ? new Intl.DateTimeFormat(localeTag(), {
        timeZone: "Asia/Kolkata",
        hour: "numeric",
        minute: "2-digit",
      }).format(new Date(aiQuotaResetAt))
    : "midnight IST";
  const totalHours = Math.floor(aiTotalUsageSeconds / 3600);
  const totalMinutes = Math.floor((aiTotalUsageSeconds % 3600) / 60);
  return (
    <section
      className="business-hub-card"
      aria-label="Business departments and AI control"
      data-testid={publicMode ? "business-hub-public" : "business-hub-owner"}
    >
      <Link
        href={publicMode ? signInTarget("/dashboard") : "/dashboard"}
        className="business-hub-business"
        aria-label="Open the Business owner dashboard"
      >
        BUSINESS
      </Link>

      <div className="business-hub-ai">
        {publicMode ? (
          <Link
            href={signInTarget("/dashboard")}
            className="business-hub-orb business-hub-orb-locked"
            aria-label="Sign in to control business AI"
            data-testid="button-public-ai-switch"
          >
            <span className="business-hub-orb-title">AI</span>
            <span className="business-hub-orb-state">ON / OFF</span>
            <Sparkles size={15} aria-hidden="true" />
          </Link>
        ) : (
          <button
            type="button"
            className={`business-hub-orb ${displayEnabled ? "is-on" : "is-off"}`}
            onClick={() => onToggleAI?.(!displayEnabled)}
            disabled={aiPending || !onToggleAI}
            aria-label={displayEnabled ? "Turn all AI features off" : "Turn all AI features on"}
            aria-pressed={displayEnabled}
            data-testid="button-global-ai-switch"
          >
            <span className="business-hub-orb-title">AI</span>
            <span className="business-hub-orb-state">{aiPending ? "Saving" : displayEnabled ? "ON" : "OFF"}</span>
            <Sparkles size={15} aria-hidden="true" />
          </button>
        )}
        <p className="business-hub-ai-caption">
          {publicMode ? "Sign in to choose" : "All AI features"}
        </p>
        {!publicMode && (
          <div className="business-hub-ai-meta" data-testid="global-ai-timer">
            <span>{displayEnabled ? `Time left ${countdown}` : "AI window off"}</span>
            <span>Total used {totalHours}h {String(totalMinutes).padStart(2, "0")}m</span>
            {typeof aiCallsRemainingToday === "number" &&
              typeof aiCallsPerDayLimit === "number" && (
                <span data-testid="global-ai-daily-quota">
                  SIE requests {aiCallsRemainingToday}/{aiCallsPerDayLimit} left today · resets {quotaResetLabel} IST · backup stop {aiHardStopCallsPerDayLimit ?? 250}/day
                </span>
              )}
            {aiModels.length > 0 && <span className="business-hub-models" title={aiModels.join(" · ")}>{aiModels.join(" · ")}</span>}
            <Link href="/owner/api-settings" className="business-hub-api-link" data-testid="link-owner-api-settings">API settings & PIN</Link>
          </div>
        )}
        {aiError && !publicMode && (
          <p role="alert" className="business-hub-ai-error" data-testid="status-global-ai-error">
            {aiError}
          </p>
        )}
      </div>

      <nav className="business-hub-departments" aria-label="Business departments">
        {departments.map((department) => {
          const Icon = department.icon;
          const href = publicMode
            ? signInTarget(department.href)
            : department.href;
          const isActive = !publicMode && active === department.key;
          return (
            <Link
              key={department.key}
              href={href}
              className={`business-hub-department ${isActive ? "is-active" : ""}`}
              aria-current={isActive ? "page" : undefined}
              data-testid={`hub-tab-${department.key}`}
            >
              <Icon size={15} aria-hidden="true" />
              <span>{department.label}</span>
            </Link>
          );
        })}
      </nav>
    </section>
  );
}

export const businessDepartmentLinks = departments;
