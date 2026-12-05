const demoMetrics = [
  {
    label: "AI use",
    value: "68%",
    detail: "of tracked business tasks",
    width: 68,
    color: "#E98E2E",
  },
  {
    label: "Production",
    value: "82%",
    detail: "of the sample target",
    width: 82,
    color: "#1F74AD",
  },
  {
    label: "Turnover",
    value: "+8%",
    detail: "sample change vs. prior period",
    width: 8,
    color: "#44986D",
  },
] as const;

export function PublicAnalyticsPreview() {
  return (
    <section
      className="mx-0 mr-12 mt-5 max-w-7xl rounded-2xl border border-[#dfe2d5] bg-[#fbfaf5] p-4 shadow-sm sm:mx-auto sm:p-6"
      aria-labelledby="public-analytics-title"
      data-testid="public-analytics-preview"
    >
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#647970]">
            Business analytics
          </p>
          <h2
            id="public-analytics-title"
            className="font-display mt-1 text-lg font-extrabold text-[#193e35]"
          >
            AI, production and turnover
          </h2>
        </div>
        <span className="rounded-full border border-[#ddd6c5] bg-[#f5f1e7] px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-[#756b57]">
          Illustrative demo
        </span>
      </div>

      <div className="mt-4 grid gap-3 md:grid-cols-3">
        {demoMetrics.map((metric) => (
          <article
            key={metric.label}
            className="rounded-xl border border-[#e8e4d9] bg-white p-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-xs font-bold text-[#50675d]">{metric.label}</h3>
                <p className="font-display mt-2 text-3xl font-extrabold tracking-tight text-[#193e35]">
                  {metric.value}
                </p>
                <p className="mt-1 text-[10px] leading-4 text-[#7b887e]">
                  {metric.detail}
                </p>
              </div>
              <span
                aria-hidden="true"
                className="mt-1 h-3 w-3 rounded-full"
                style={{ backgroundColor: metric.color }}
              />
            </div>
            <div
              className="mt-4 h-2 overflow-hidden rounded-full bg-[#ecebe4]"
              role="progressbar"
              aria-label={`${metric.label} illustrative percentage`}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={metric.width}
            >
              <div
                className="h-full rounded-full"
                style={{ width: `${metric.width}%`, backgroundColor: metric.color }}
              />
            </div>
          </article>
        ))}
      </div>

      <p className="mt-3 text-[10px] leading-4 text-[#7b887e]">
        Sample figures only—not live business results or proof that AI caused a change.
        Owner analytics should use approved production and turnover records.
      </p>
    </section>
  );
}
