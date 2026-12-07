import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Lock, RefreshCw, ShieldCheck } from "lucide-react";
import { getStagingFraudGuardReadiness, runStagingFraudGuardOfflineProof } from "./generated/fraudguard";
import {
  GetStagingFraudGuardReadinessResponse,
  RunStagingFraudGuardOfflineProofResponse,
} from "@workspace/aimm-staging-contracts";

const queryKey = ["staging-only-fraudguard-readiness"];
export function FraudGuardPreparation() {
  const client = useQueryClient();
  const readiness = useQuery({
    queryKey, queryFn: async () => GetStagingFraudGuardReadinessResponse.parse(await getStagingFraudGuardReadiness()),
    refetchInterval: 30000,
  });
  const proof = useMutation({
    mutationFn: async () => RunStagingFraudGuardOfflineProofResponse.parse(await runStagingFraudGuardOfflineProof()),
    onSuccess: (lastProof) => {
      client.setQueryData(queryKey, (previous: typeof readiness.data) => previous ? { ...previous, lastProof } : previous);
      void client.invalidateQueries({ queryKey });
    },
  });
  const data = readiness.data;
  return <section className="mt-8 max-w-3xl rounded-2xl border border-[#e4dfd3] bg-[#fbfaf5] p-5" aria-labelledby="fraudguard-preparation-title">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 id="fraudguard-preparation-title" className="font-display text-xl font-extrabold text-[#294a40]">FraudGuard test preparation</h2>
      <span className="inline-flex items-center gap-1 rounded-full bg-[#f7e7d9] px-3 py-1 text-xs font-bold text-[#a35d40]"><Lock size={12} />Disconnected</span>
    </div>
    <p className="mt-3 text-sm leading-6 text-[#6f8076]">Local checks only. This page cannot contact the receiver, verify a sender key, send an event, or call SIE. A successful offline proof is not evidence of delivery.</p>
    {readiness.isPending && <p role="status" className="mt-4 text-sm">Reading local configuration…</p>}
    {readiness.isError && <p role="alert" className="mt-4 text-sm text-red-800">Local readiness could not be loaded. External access remains disabled.</p>}
    {data && <>
      <dl className="mt-4 grid gap-2 rounded-xl bg-[#f1f2e9] p-4 text-xs">
        <dt className="font-bold">Approved HTTPS base</dt><dd className="break-all">{data.receiverBaseUrl ?? "Not configured or rejected"}</dd>
        <dt className="font-bold">Health path · not contacted</dt><dd>{data.healthPath}</dd>
        <dt className="font-bold">Anomaly path · no event sent</dt><dd>{data.eventPath}</dd>
        <dt className="font-bold">Runtime reason</dt><dd className="break-all">{data.reason}</dd>
      </dl>
      <ul className="mt-4 space-y-3">
        {data.credentials.map(c => <li key={c.name} className="text-xs">
          <code className="block break-all font-bold text-[#294a40]">{c.name}</code>
          <span className="text-[#6f8076]">{c.present ? "Present · value hidden · not verified" : "Missing · add only in staging-specific Replit Secrets"}</span>
        </li>)}
      </ul>
      <p className="mt-3 text-xs leading-5 text-[#6f8076]">Use a distinct staging/company <strong>sender key</strong>, never an admin token. No key values are accepted or displayed here. Restart the staging workflow after updating its secrets.</p>
      <details className="mt-4 rounded-xl border border-[#e4dfd3] p-3 text-xs">
        <summary className="cursor-pointer font-bold">Why live checks remain blocked</summary>
        <ul className="mt-2 list-disc space-y-2 pl-4">{data.blockedReasons.map(reason => <li key={reason}>{reason}</li>)}</ul>
      </details>
    </>}
    <div className="mt-5 flex flex-wrap gap-2">
      <button type="button" disabled={readiness.isFetching} onClick={() => void readiness.refetch()} className="inline-flex items-center gap-2 rounded-lg border border-[#cfd8cb] px-3 py-2 text-xs font-bold disabled:opacity-50"><RefreshCw size={13} />Refresh local status</button>
      <button type="button" disabled={proof.isPending} onClick={() => proof.mutate()} className="inline-flex items-center gap-2 rounded-lg bg-[#286252] px-3 py-2 text-xs font-bold text-white disabled:opacity-50"><ShieldCheck size={13} />{proof.isPending ? "Running offline fixtures…" : "Run offline safety proof"}</button>
      <button type="button" disabled title="Requires a separately approved operator command." className="rounded-lg bg-stone-200 px-3 py-2 text-xs text-stone-600">Live GET locked</button>
      <button type="button" disabled title="No web sender or approval endpoint is exposed." className="rounded-lg bg-stone-200 px-3 py-2 text-xs text-stone-600">Send event locked</button>
    </div>
    {proof.isError && <p role="alert" className="mt-3 text-xs text-red-800">The offline proof could not finish or be saved. No receiver contact was attempted.</p>}
    <p className="mt-4 text-xs leading-5 text-[#6f8076]">Prepared guard policy: one attempt per explicit operator approval, no retries; 2-second primary abort and 3-second backup timeout. Ten counted attempts per IST date, paced 2h 24m apart; backup stop at 15. The operator-only tool is not connected to this page, wrappers or scheduled jobs. No live trial has run.</p>
    {data?.lastProof && <div className="mt-5 rounded-xl border border-[#cfe0d2] bg-[#eef4ec] p-4 text-xs" data-testid="staging-offline-proof">
      <h3 className="font-bold">OFFLINE fixture proof: {data.lastProof.passed ? "passed" : "failed"}</h3>
      <p className="mt-1">Saved {new Date(data.lastProof.checkedAt).toLocaleString()} · 0 receiver requests · 0 provider calls</p>
      <ul className="mt-3 space-y-1">{data.lastProof.checks.map(c => <li key={c.name}>{c.passed ? "PASS" : "FAIL"} · {c.name}</li>)}</ul>
    </div>}
  </section>;
}
