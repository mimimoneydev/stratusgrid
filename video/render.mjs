// Deterministic frame renderer: drives video/scenes.html via window.SG.seek(t) and captures JPEG frames.
// Usage:
//   node render.mjs                         # full render → build/frames/f_00000.jpg …
//   node render.mjs --times 1.5,8,14        # preview stills → build/preview/t_<sec>.jpg
//   node render.mjs --from 0 --to 900       # partial frame range
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "/Users/mike/.npm-global/lib/node_modules/@playwright/cli/node_modules/playwright-core/index.mjs";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const BUILD = path.join(ROOT, "build");
const timeline = JSON.parse(fs.readFileSync(path.join(BUILD, "timeline.json"), "utf8"));
const boxes = JSON.parse(fs.readFileSync(path.join(ROOT, "assets", "boxes.json"), "utf8"));
const fps = Number(process.env.FPS || timeline.fps || 30);
const totalFrames = Math.round(timeline.total * fps);

const argv = process.argv.slice(2);
const arg = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : null; };
const times = arg("--times");
const from = Number(arg("--from") ?? 0);
const to = Number(arg("--to") ?? totalFrames);

const browser = await chromium.launch({ headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-gpu", "--disable-dev-shm-usage", "--use-gl=swiftshader", "--font-render-hinting=none"] });
const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
page.on("pageerror", (e) => console.error("PAGEERROR", String(e).slice(0, 300)));
page.on("console", (m) => { if (m.type() === "error") console.error("CONSOLE", m.text().slice(0, 200)); });

await page.addInitScript(({ tl, bx }) => { window.__TIMELINE__ = tl; window.__BOXES__ = bx; }, { tl: timeline, bx: boxes });
await page.goto(pathToFileURL(path.join(ROOT, "scenes.html")).href, { waitUntil: "load", timeout: 60000 });
await page.evaluate(() => document.fonts.ready);
await page.waitForFunction(() => Array.from(document.images).every((i) => i.complete && i.naturalWidth > 0), null, { timeout: 60000 });
const fontsOk = await page.evaluate(() => ({ inter: document.fonts.check('800 60px Inter'), mono: document.fonts.check('700 20px "JetBrains Mono"'), tl: !!window.__TIMELINE__, n: document.images.length }));
console.log("fonts", JSON.stringify(fontsOk));
await page.waitForTimeout(400);

if (times) {
  const dir = path.join(BUILD, "preview");
  fs.mkdirSync(dir, { recursive: true });
  for (const ts of times.split(",").map(Number)) {
    await page.evaluate((t) => window.SG.seek(t), ts);
    await page.waitForTimeout(60);
    const file = path.join(dir, `t_${ts.toFixed(2).padStart(6, "0")}.jpg`);
    await page.screenshot({ type: "jpeg", quality: 82, path: file });
    console.log("preview", ts, "→", path.basename(file));
  }
  await browser.close();
  process.exit(0);
}

const dir = path.join(BUILD, "frames");
fs.mkdirSync(dir, { recursive: true });
const t0 = Date.now();
for (let i = from; i < to; i++) {
  const t = i / fps;
  await page.evaluate((tt) => window.SG.seek(tt), t);
  const file = path.join(dir, `f_${String(i).padStart(5, "0")}.jpg`);
  await page.screenshot({ type: "jpeg", quality: 93, path: file });
  if ((i - from) % 150 === 0) {
    const el = (Date.now() - t0) / 1000;
    const done = i - from + 1;
    const rate = done / el;
    console.log(`frame ${i}/${to} t=${t.toFixed(2)}s  ${rate.toFixed(1)} fps  eta ${(((to - i) / rate) / 60).toFixed(1)} min`);
  }
}
console.log("RENDER_DONE", from, to, ((Date.now() - t0) / 1000).toFixed(1) + "s");
await browser.close();
