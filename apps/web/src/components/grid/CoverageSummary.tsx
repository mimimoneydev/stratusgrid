"use client";

import { computeCoverageSummary } from "@/lib/gridReal";

export function CoverageSummary() {
  const coverage = computeCoverageSummary();
  const format = (value: number) => value.toLocaleString("en-US");

  return (
    <div
      data-testid="coverage-summary"
      className="mt-3 rounded-xl border border-edge/70 bg-[#070D19]/60 px-3 py-2.5 text-[10.5px] leading-relaxed text-slate-500"
    >
      <div className="label-caps">Evidence coverage</div>
      <div className="mt-1">
        {format(coverage.slices.withN20)} of {format(coverage.slices.total)} team-map-side slices ({Math.round(coverage.slices.shareN20 * 100)}%) have n ≥ {coverage.threshold} · median {format(coverage.slices.medianRounds)} rounds · {format(coverage.insights.withN20)} of {format(coverage.insights.total)} curated cards carry n ≥ {coverage.threshold}
      </div>
    </div>
  );
}
