// Deterministic renderer for the README diagrams (cover PNG + animated GIF frames).
// Usage:
//   node render.mjs --scene cover                 # → docs/readme/cover.png (2x supersampled, downscaled)
//   node render.mjs --scene arch                  # → build/readme/arch/f_0000.png …
//   node render.mjs --preview arch 2.5,5.0,8.5    # → build/readme/preview/arch_<t>.png
//   node render.mjs --scene all                   # cover + frames for arch, flow, badges
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "/Users/mike/.npm-global/lib/node_modules/@playwright/cli/node_modules/playwright-core/index.mjs";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(ROOT, "../..");
const BUILD = path.join(REPO, "build", "readme");
const OUT = path.join(REPO, "docs", "readme");

const SCENES = {
  cover: { w: 1600, h: 640, dsr: 2, fps: 0, dur: 0 },
  arch: { w: 1400, h: 820, dsr: 1.5, fps: 12, dur: 11.0 },
  flow: { w: 1400, h: 820, dsr: 1.5, fps: 12, dur: 11.6 },
  badges: { w: 1400, h: 220, dsr: 1.5, fps: 12, dur: 6.0 },
};

const argv = process.argv.slice(2);
const arg = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : null; };
const sceneArg = arg("--scene") || "all";
const previewArg = arg("--preview");
const previewTimes = previewArg ? argv[argv.indexOf("--preview") + 1] : null;

const htmlUrl = pathToFileURL(path.join(ROOT, "diagrams.html")).href;

async function openScene(browser, name) {
  const cfg = SCENES[name];
  const ctx = await browser.newContext({
    viewport: { width: cfg.w, height: cfg.h },
    deviceScaleFactor: cfg.dsr,
  });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.error("PAGEERROR", name, String(e).slice(0, 300)));
  page.on("console", (m) => { if (m.type() === "error") console.error("CONSOLE", name, m.text().slice(0, 200)); });
  await page.goto(`${htmlUrl}?scene=${name}`, { waitUntil: "load", timeout: 60000 });
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => Promise.all([
    document.fonts.load('700 12px Inter'), document.fonts.load('500 12px Inter'),
    document.fonts.load('600 12px "JetBrains Mono"'), document.fonts.load('800 12px "JetBrains Mono"'),
  ]));
  await page.waitForTimeout(200);
  const fonts = await page.evaluate(() => ({
    inter: document.fonts.check('800 30px Inter'),
    mono: document.fonts.check('700 20px "JetBrains Mono"'),
  }));
  await page.waitForTimeout(350);
  return { ctx, page, cfg, fonts };
}

const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-gpu", "--disable-dev-shm-usage", "--use-gl=swiftshader", "--font-render-hinting=none"],
});

if (previewTimes) {
  const name = sceneArg === "all" ? "arch" : sceneArg;
  const { ctx, page, cfg, fonts } = await openScene(browser, name);
  console.log("fonts", JSON.stringify(fonts));
  const dir = path.join(BUILD, "preview");
  fs.mkdirSync(dir, { recursive: true });
  for (const ts of previewTimes.split(",").map(Number)) {
    await page.evaluate(([n, t]) => window.SG.seek(n, t), [name, ts]);
    await page.waitForTimeout(80);
    const file = path.join(dir, `${name}_${ts.toFixed(2)}.png`);
    await page.screenshot({ type: "png", path: file });
    console.log("preview", name, ts, "→", path.relative(REPO, file));
  }
  await ctx.close();
  await browser.close();
  process.exit(0);
}

const names = sceneArg === "all" ? Object.keys(SCENES) : [sceneArg];
fs.mkdirSync(OUT, { recursive: true });

for (const name of names) {
  const { ctx, page, cfg, fonts } = await openScene(browser, name);
  console.log(name, "fonts", JSON.stringify(fonts));
  if (name === "cover") {
    await page.evaluate(() => window.SG.seek("cover", 0));
    await page.waitForTimeout(100);
    const file = path.join(OUT, "cover.png");
    await page.screenshot({ type: "png", path: file });
    console.log("cover →", path.relative(REPO, file));
  } else {
    const dir = path.join(BUILD, name);
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    const frames = Math.round(cfg.dur * cfg.fps);
    const t0 = Date.now();
    for (let i = 0; i < frames; i++) {
      const t = i / cfg.fps;
      await page.evaluate(([n, tt]) => window.SG.seek(n, tt), [name, t]);
      const file = path.join(dir, `f_${String(i).padStart(4, "0")}.png`);
      await page.screenshot({ type: "png", path: file });
      if (i % 30 === 0) console.log(name, i, "/", frames);
    }
    console.log(name, "frames", frames, "in", ((Date.now() - t0) / 1000).toFixed(1) + "s");
  }
  await ctx.close();
}

await browser.close();
