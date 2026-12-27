#!/usr/bin/env bash
# Run JetBrains headless code inspections for StratusGrid and summarise the findings.
#
# Usage:
#   scripts/jetbrains/inspect.sh [output-dir]
#
# Defaults to docs/jetbrains/inspections. Requires WebStorm.app and PyCharm.app
# under /Applications (override with WEBSTORM_HOME / PYCHARM_HOME).
#
# Notes:
# - Inspections run headless via each IDE's bundled `inspect.sh` with the
#   "Project Default" profile. They work before the GUI first-run dialogs
#   (User Agreement / licence) have been completed.
# - `apps/web/.next` is removed first: Next.js `output: "standalone"` copies a
#   second package.json + node_modules tree into `.next/standalone`, which makes
#   WebStorm resolve `@/*` imports against the copy and reports false
#   "unused export" findings.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
WEB="$REPO_ROOT/apps/web"
ENGINE="$REPO_ROOT/services/engine"
OUT="${1:-$REPO_ROOT/docs/jetbrains/inspections}"

WEBSTORM_INSPECT="${WEBSTORM_HOME:-/Applications/WebStorm.app}/Contents/bin/inspect.sh"
PYCHARM_INSPECT="${PYCHARM_HOME:-/Applications/PyCharm.app}/Contents/bin/inspect.sh"

for bin in "$WEBSTORM_INSPECT" "$PYCHARM_INSPECT"; do
  if [[ ! -x "$bin" ]]; then
    echo "error: inspector not found or not executable: $bin" >&2
    exit 1
  fi
done

echo "==> Clearing web build output so WebStorm resolves modules from apps/web"
rm -rf "$WEB/.next" "$WEB/tsconfig.tsbuildinfo"

mkdir -p "$OUT/webstorm" "$OUT/pycharm"
find "$OUT/webstorm" "$OUT/pycharm" -maxdepth 1 -name '*.xml' -delete 2>/dev/null || true

echo "==> WebStorm inspections (apps/web)"
"$WEBSTORM_INSPECT" "$WEB" "Project Default" "$OUT/webstorm" -v2 > "$OUT/webstorm.log" 2>&1 || true

echo "==> PyCharm inspections (services/engine)"
"$PYCHARM_INSPECT" "$ENGINE" "Project Default" "$OUT/pycharm" -v2 > "$OUT/pycharm.log" 2>&1 || true

rm -f "$OUT/webstorm/.descriptions.xml" "$OUT/pycharm/.descriptions.xml"

python3 - "$OUT" <<'PY'
import collections
import glob
import json
import os
import sys
import time
import xml.etree.ElementTree as ET

out = sys.argv[1]


def summarize(folder: str) -> dict:
    per: collections.Counter = collections.Counter()
    problems = []
    for path in sorted(glob.glob(os.path.join(folder, "*.xml"))):
        try:
            root = ET.parse(path).getroot()
        except Exception:
            continue
        for prob in root.iter("problem"):
            name = os.path.basename(path).replace(".xml", "")
            per[name] += 1
            problems.append(
                {
                    "inspection": name,
                    "file": os.path.relpath(prob.findtext("file") or "", start=os.path.dirname(out)),
                    "line": prob.findtext("line") or "",
                    "description": " ".join((prob.findtext("description") or "").split()),
                }
            )
    return {"total": sum(per.values()), "byInspection": dict(per.most_common()), "problems": problems}


report = {
    "generatedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
    "webstorm": summarize(os.path.join(out, "webstorm")),
    "pycharm": summarize(os.path.join(out, "pycharm")),
}
with open(os.path.join(out, "summary.json"), "w", encoding="utf-8") as fh:
    json.dump(report, fh, ensure_ascii=False, indent=2)

lines = [
    "# JetBrains inspection summary",
    "",
    f"Generated {report['generatedAt']} by `scripts/jetbrains/inspect.sh`.",
    "",
    "| IDE | Project | Findings | Breakdown |",
    "| --- | --- | --- | --- |",
]
for key, label, project in (("webstorm", "WebStorm 2026.3", "apps/web"), ("pycharm", "PyCharm 2026.3", "services/engine")):
    section = report[key]
    breakdown = ", ".join(f"{k} {v}" for k, v in section["byInspection"].items()) or "—"
    lines.append(f"| {label} | `{project}` | **{section['total']}** | {breakdown} |")
lines += [
    "",
    "Raw per-inspection XML reports live in `webstorm/` and `pycharm/`; full details are in `summary.json`.",
    "The numbers include intentional patterns flagged as style warnings (for example re-throwing a caught",
    "`ApiError` or calling the deprecated `execCommand('copy')` as a clipboard fallback).",
]
with open(os.path.join(out, "SUMMARY.md"), "w", encoding="utf-8") as fh:
    fh.write("\n".join(lines) + "\n")

print("\n".join(lines))
PY
