import { GRID_OVERVIEW, computeOperatorProfile, getGridInsights, mapLabel, pct, teamDisplay } from "@/lib/gridReal";
import type { GridInsight } from "@/lib/gridTypes";
import { evidenceLine, soWhat } from "@/components/grid/InsightCard";

/**
 * Exportable counter-strat playbook, built purely client-side from the embedded
 * aggregate bundle (no network, so snapshot mode works). Mirrors the engine's
 * `grid_real.build_playbook` markdown section by section and carries no date
 * stamp, so the same matchup always yields the same file.
 */

/** Evidence text as shown on the card; operator cards also carry their Wilson interval. */
function playbookEvidence(ins: GridInsight): { text: string; n: number; denominated: boolean } {
  const ev = evidenceLine(ins);
  const e = ins.evidence;
  if (ins.category === "operator" && e.possessionRounds != null && e.roundsPlayed) {
    const text = ev.ci && ev.ci.length === 2 ? ev.text.replace(/\)$/, `, 95% CI ${pct(ev.ci[0])}–${pct(ev.ci[1])})`) : ev.text;
    return { text, n: e.roundsPlayed, denominated: true };
  }
  if (ev.bar) return { text: ev.text, n: e.denominator ?? 0, denominated: true };
  return { text: ev.text, n: e.rounds ?? e.possessionRounds ?? e.samples ?? e.casts ?? 0, denominated: false };
}

export function playbookFilename(team: string, mapId: string | null): string {
  const slug = teamDisplay(team).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "team";
  return `stratusgrid-playbook-${slug}-${mapId ?? "all-maps"}.md`;
}

export function buildPlaybookMarkdown(team: string, mapId: string | null): string {
  const cov = GRID_OVERVIEW.coverage;
  // Same ranking as the Coach Mode Step 3 blueprint: top three of getGridInsights(…, 6).
  const top = getGridInsights(team, mapId, 6).slice(0, 3);
  const lines: string[] = [
    "# StratusGrid counter-strat playbook",
    `**Cloud9 vs ${teamDisplay(team)} · ${mapId ? mapLabel(mapId) : "all maps"}**`,
    `Source: official GRID hackathon corpus — ${cov.series} series · ${cov.rounds.toLocaleString("en-US")} rounds · ${cov.maps} maps. Every share carries an observed round denominator and a 95% Wilson interval.`,
    "",
    "## Tendencies to punish",
  ];
  const evidence = top.map(playbookEvidence);
  if (top.length) {
    top.forEach((ins, i) => {
      lines.push(`### P${i + 1} · ${ins.abilityLabel ?? ins.category} → ${ins.zone}`);
      lines.push(`- Evidence: ${evidence[i].text}`);
      lines.push(`- So what: ${soWhat(ins)}`);
      lines.push(`- Action: ${ins.counter}`);
    });
  } else {
    lines.push("No scouting tendencies for this team and map in the committed aggregates.");
  }

  const holders = computeOperatorProfile({ team, map: mapId }).holders.filter((h) => h.roundsPlayed > 0);
  const sniper = holders.reduce<(typeof holders)[number] | null>((best, h) => (!best || h.possessionRounds > best.possessionRounds ? h : best), null);
  if (sniper) {
    const rate = pct(sniper.possessionRounds / sniper.roundsPlayed);
    const ci = sniper.ci ? `, 95% CI ${pct(sniper.ci[0])}–${pct(sniper.ci[1])}` : "";
    lines.push("## Sniper check");
    lines.push(`- ${sniper.player}: buys the Operator in ${sniper.possessionRounds} of ${sniper.roundsPlayed} rounds (${rate}${ci})`);
  }

  lines.push("## Check before you use it");
  if (evidence[0]) {
    lines.push(
      evidence[0].denominated
        ? `- Sample: n = ${evidence[0].n} rounds for the first tendency — denominator from the official round scan.`
        : `- Sample: n = ${evidence[0].n} rounds for the first tendency — raw count, no round denominator in this slice.`,
    );
  } else {
    lines.push("- Sample: no tendency in this slice, so there is no round denominator to check.");
  }
  lines.push("- Synthetic sandbox numbers are never mixed into this playbook.");
  return `${lines.join("\n")}\n`;
}
