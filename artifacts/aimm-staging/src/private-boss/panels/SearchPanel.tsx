import { useState, type FormEvent } from "react";
import { Search } from "lucide-react";
import { useBossSearch } from "../hooks";
import { Empty, ErrorLine, Panel, btnPrimary, inputCls } from "../ui";
import { ReadAloud } from "../ReadAloud";

export function SearchPanel() {
  const [q, setQ] = useState("");
  const search = useBossSearch();
  const submit = (e: FormEvent) => { e.preventDefault(); if (q.trim().length >= 2) search.mutate(q.trim()); };
  const res = search.data;
  return (
    <Panel title="Find in evidence" hint="Local keyword retrieval over reviewed business records and the latest report revisions. No model is called and no answer is generated; you read the cited sources yourself.">
      <form onSubmit={submit} className="flex gap-2">
        <input className={inputCls} value={q} maxLength={500} placeholder="e.g. Surat dispatch delay, GST credit" onChange={e => setQ(e.target.value)} data-testid="input-search" />
        <button className={btnPrimary} disabled={search.isPending || q.trim().length < 2} data-testid="button-search"><Search className="h-4 w-4" />{search.isPending ? "Searching…" : "Search"}</button>
      </form>
      <div className="mt-3 space-y-2">
        <ErrorLine error={search.isError ? (search.error as Error).message : null} />
        {search.isPending && <div className="h-16 animate-pulse rounded-xl bg-muted" />}
        {res && <>
          <p className="font-mono-ui text-[11px] text-muted-foreground" data-testid="text-search-explanation">{res.explanation} · model called: no</p>
          {!res.hits.length ? <Empty>No reviewed source matched “{res.query}”.</Empty> : res.hits.map(h => (
            <article key={h.id} data-testid={`card-hit-${h.id}`} className="rounded-xl border border-border p-3">
              <div className="flex flex-wrap items-center gap-2 text-sm"><b className="flex-1">{h.title}</b><span className="font-mono-ui text-[10px] text-muted-foreground">{h.sourceType} · {h.date} · {h.id.slice(0, 8)} · {h.score} terms</span></div>
              <p className="mt-1 whitespace-pre-wrap text-xs text-muted-foreground">{h.text}</p>
              <div className="mt-2"><ReadAloud text={h.text} id={h.id} /></div>
            </article>
          ))}
        </>}
      </div>
    </Panel>
  );
}
