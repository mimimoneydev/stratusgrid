# Task 03 — Coach Mode, submission package and verification

**Goal.** Make the product usable by a coach with little analytics background and produce a submission-ready repository.

**Owns**
- `apps/web/src/components/grid/CoachMode.tsx`
- `apps/web/e2e/scouting.spec.ts`, `apps/web/playwright.config.ts`, `.github/workflows/ci.yml`
- `README.md`, `AI_SHOWCASE.md`, `docs/*`

**Coach Mode**
1. Pick the matchup — search 176 teams, choose a map, see series count, cast count, sniper samples and round denominators.
2. Read three tendencies — plain-language “So what”, evidence bar, hot-zone mini map.
3. Counter blueprint — one action per tendency with priority, sample-size check and copy-brief.

**Acceptance**
- Coach Mode flow is covered by Playwright and works offline (embedded snapshot).
- CI runs pytest, `tsc --noEmit`, `next build` and Playwright.
- `docs/DEVPOST_SUBMISSION.md` and `docs/DEMO_VIDEO_SCRIPT.md` are complete and consistent with the app.
