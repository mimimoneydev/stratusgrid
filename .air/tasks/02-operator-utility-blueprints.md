# Task 02 — Build the two Category 1 blueprint features on real data

**Goal.** Close the gap against the featured blueprints: Operator Tendency & Sniper Profiler and Utility Placement & Ability Analysis, both on official GRID aggregates.

**Owns**
- `apps/web/src/components/grid/OperatorPanel.tsx`, `UtilityPanel.tsx`, `SelfScoutPanel.tsx`, `InsightCard.tsx`
- `services/engine/app/grid_real.py` (query_operator, query_utility, get_insights)

**Operator profiler requirements**
- Possession / buy rate per holder (`possessionRounds / roundsPlayed`) with 95% CI and best map.
- Handoffs per team-map (`operatorHandoffs`) with total holder changes.
- Hold-timing windows (`0-20s`, `20-40s`, `40s+`) and aggressive-vs-passive setup depth (forward `by >= 6` vs deep) with shares.
- Setup-zone ranking with samples, shares, CIs and top player per zone.

**Utility placement requirements**
- Per-ability placement heatmap on the original 12×12 schematic with counts and zone callouts.
- Attack/defense split, timing bucket and category filters; placeable-utility priority list (trapwire, turret, bots, walls).
- Cast-origin (observed) vs inferred-landing (modelled from the ability supplement) as an explicit toggle with a clear label.
- Percentages of round denominators wherever the bundle carries them; otherwise state `n rounds · no round denominator in this slice`.

**Self-scout requirements**
- Cloud9 and Cloud9 GC predictability cards with the exact habit and a concrete fix.

**Acceptance**
- Every card shows a sample size and a confidence interval (or explicitly says why it cannot).
- Playwright e2e covers utility, sniper and self-scout tabs.
