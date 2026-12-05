import type { ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { ErrorBoundary, type ErrorFallbackProps } from "./error-boundary";
import { workspaceParent } from "@/lib/navigation";

function PageRecovery({ resetError }: ErrorFallbackProps) {
  const [location] = useLocation();
  const parent = workspaceParent(location) ?? { href: "/dashboard", label: "Overview" };
  return <section role="alert" data-testid="workspace-page-error" className="rounded-2xl border border-[#e5c9ba] bg-[#fcf3eb] p-6 text-[#193e35]">
    <h1 className="text-xl font-bold">This page couldn’t load</h1>
    <p className="mt-2 text-sm leading-6">You can still use the menu or return to {parent.label}. No action has been retried.</p>
    <div className="mt-4 flex flex-wrap gap-3">
      <button type="button" onClick={resetError} className="min-h-11 rounded-lg bg-[#286252] px-4 text-sm font-bold text-white">Retry page</button>
      <Link href={parent.href} data-testid="link-page-error-back" className="inline-flex min-h-11 items-center rounded-lg border border-[#d8d2c4] px-4 text-sm font-semibold">Back to {parent.label}</Link>
      <a href={`${import.meta.env.BASE_URL}dashboard`} className="inline-flex min-h-11 items-center px-3 text-sm underline">Reload overview</a>
    </div>
  </section>;
}

export function WorkspacePageBoundary({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  return <ErrorBoundary resetKey={location} FallbackComponent={PageRecovery}>{children}</ErrorBoundary>;
}
