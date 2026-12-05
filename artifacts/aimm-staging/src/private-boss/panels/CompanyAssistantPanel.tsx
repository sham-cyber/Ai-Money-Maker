import { useState, type FormEvent } from "react";
import { useBossIntake, type BossView } from "../hooks";
import { fmtIST, ROLE_LABEL } from "../lib";
import { Empty, ErrorLine, Field, Panel, btnGhost, btnPrimary, inputCls } from "../ui";

type Department = "finance" | "sales" | "hr" | "production" | "marketing";
const DEPARTMENTS: Department[] = ["finance", "sales", "hr", "production", "marketing"];

export function CompanyAssistantPanel({ view, ownerId }: { view: BossView; ownerId: string }) {
  const request = useBossIntake(ownerId);
  const [mode, setMode] = useState<"manual" | "search">("manual");
  const [department, setDepartment] = useState<Department>("finance");
  const [question, setQuestion] = useState("Find the GST number");
  const [url, setUrl] = useState("");
  const [text, setText] = useState("");
  const [gstin, setGstin] = useState("");
  const rows = view.intakes.filter(row => row.department === department).slice(-30).reverse();
  const pending = request.isPending || view.intakes.some(row => row.status === "pending");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (pending) return;
    const common = { department, question: question.trim(), url: url.trim() };
    request.mutate(mode === "search" ? { ...common, mode } : { ...common, mode, text: text.trim(), gstin: gstin.trim() });
  };
  return (
    <Panel title="It’s AshaRatna Tech. How can I help you?"
      hint="Choose Manual or Search. Search checks only the exact website page you supply, extracts a short departmental brief and stops. This is source extraction—not a paid SIE answer.">
      <div className="mb-4 flex gap-2">
        <button type="button" className={mode === "manual" ? btnPrimary : btnGhost} disabled={pending}
          onClick={() => setMode("manual")} data-testid="choice-manual">Manual</button>
        <button type="button" className={mode === "search" ? btnPrimary : btnGhost} disabled={pending}
          onClick={() => setMode("search")} data-testid="choice-search">Search</button>
      </div>
      <form onSubmit={submit} className="space-y-3">
        <div className="grid gap-3 md:grid-cols-2">
          <Field label="Department">
            <select className={inputCls} value={department} onChange={e => setDepartment(e.target.value as Department)} disabled={pending} data-testid="intake-department">
              {DEPARTMENTS.map(role => <option key={role} value={role}>{ROLE_LABEL[role]}</option>)}
            </select>
          </Field>
          <Field label="Your question">
            <input className={inputCls} value={question} onChange={e => setQuestion(e.target.value)} minLength={2} maxLength={200} required disabled={pending} data-testid="intake-question" />
          </Field>
        </div>
        <Field label={mode === "search" ? "Exact public HTTPS page to search" : "Source website (optional)"}>
          <input className={inputCls} type="url" placeholder="https://company.example/contact" value={url}
            onChange={e => setUrl(e.target.value)} maxLength={2048} required={mode === "search"} disabled={pending}
            autoCapitalize="none" autoComplete="off" data-testid="intake-url" />
        </Field>
        {mode === "manual" && <>
          <Field label="Department information">
            <textarea className={`${inputCls} min-h-24`} value={text} onChange={e => setText(e.target.value)} maxLength={1200} required disabled={pending} data-testid="intake-manual-text" />
          </Field>
          <Field label="GSTIN (optional, entered manually)">
            <input className={inputCls} value={gstin} onChange={e => setGstin(e.target.value.toUpperCase())} maxLength={15} disabled={pending} data-testid="intake-gstin" />
          </Field>
        </>}
        <p className="text-xs text-muted-foreground">
          Search: one exact page only, 7-second deadline and independent 10-second worker stop. No links, redirects, search engine, retries, provider calls or cookies. Nothing starts until you press the button.
        </p>
        <button className={btnPrimary} disabled={pending} data-testid="intake-submit">
          {pending ? "Working within the time limit…" : mode === "manual" ? "Save to department sheet" : "Search this page, save and stop"}
        </button>
        <ErrorLine error={request.isError ? (request.error as Error).message : null} />
      </form>
      <h3 className="mb-2 mt-6 text-sm font-bold">{ROLE_LABEL[department]} data sheet</h3>
      <p className="mb-3 text-xs text-muted-foreground">
        Saved privately to your account. Entries are unverified drafts; published GST mentions do not prove company ownership or active registration.
        Completed entries also appear in Evidence for review. No profit/loss figures are inferred.
      </p>
      {!rows.length ? <Empty>Choose Manual or provide a website page to begin this department’s sheet.</Empty> :
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full min-w-[640px] text-left text-xs">
            <thead><tr className="border-b border-border bg-secondary">
              {["Question / date", "Brief", "GSTIN", "Source / status"].map(label => <th key={label} className="p-3">{label}</th>)}
            </tr></thead>
            <tbody>{rows.map(row => <tr key={row.id} className="border-b border-border align-top" data-testid={`intake-row-${row.id}`}>
              <td className="max-w-44 p-3"><b>{row.question}</b><br />{fmtIST(row.createdAt)}</td>
              <td className="max-w-sm whitespace-pre-wrap p-3">{row.brief || "Stopped or pending; no data filled."}
                <p className="mt-2 text-muted-foreground">{row.note}</p>
                {row.sourceExcerpt && <blockquote className="mt-2 border-l-2 border-primary pl-2">{row.sourceExcerpt}</blockquote>}
                {row.candidates.length > 1 && <p className="mt-2">Candidates: {row.candidates.join(", ")}. Use Manual to select.</p>}
              </td>
              <td className="whitespace-nowrap p-3 font-mono">{row.gstin || "Not established"}</td>
              <td className="max-w-52 break-words p-3">
                {row.url ? <span>{row.url}</span> : "Manual owner entry"}<br /><b>{row.status}</b>
                {["timeout", "failed", "stopped"].includes(row.status) && <button type="button" className={`${btnGhost} mt-2`} disabled={pending}
                  onClick={() => { setMode("search"); setQuestion(row.question); setUrl(row.url); request.reset(); }}>
                  Load pending request
                </button>}
              </td>
            </tr>)}</tbody>
          </table>
        </div>}
    </Panel>
  );
}
