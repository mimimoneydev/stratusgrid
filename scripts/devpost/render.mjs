// Renders the 3:2 Devpost thumbnail from logo.html with Playwright (2x supersampled).
// Usage: node render.mjs            → build/devpost/thumbnail-raw.png (3000×2000)
//        node render.mjs --final    → also writes docs/devpost/devpost-thumbnail.png (1800×1200, 3:2)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "/Users/mike/.npm-global/lib/node_modules/@playwright/cli/node_modules/playwright-core/index.mjs";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(ROOT, "../..");
const BUILD = path.join(REPO, "build", "devpost");
const OUT = path.join(REPO, "docs", "devpost");

fs.mkdirSync(BUILD, { recursive: true });
fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-gpu", "--disable-dev-shm-usage", "--use-gl=swiftshader", "--font-render-hinting=none"],
});
const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
page.on("pageerror", (e) => console.error("PAGEERROR", String(e).slice(0, 300)));
page.on("console", (m) => { if (m.type() === "error") console.error("CONSOLE", m.text().slice(0, 200)); });

await page.goto(pathToFileURL(path.join(ROOT, "logo.html")).href, { waitUntil: "load", timeout: 60000 });
await page.evaluate(() => document.fonts.ready);
await page.evaluate(() => Promise.all([
  document.fonts.load('900 112px Inter'),
  document.fonts.load('800 46px Inter'),
  document.fonts.load('500 23px Inter'),
  document.fonts.load('600 19px "JetBrains Mono"'),
  document.fonts.load('700 18px "JetBrains Mono"'),
]));
await page.waitForFunction(() => Array.from(document.images).every((i) => i.complete && i.naturalWidth > 0), null, { timeout: 30000 });
const fonts = await page.evaluate(() => ({
  inter: document.fonts.check('900 112px Inter'),
  mono: document.fonts.check('600 19px "JetBrains Mono"'),
}));
await page.waitForTimeout(300);
console.log("fonts", JSON.stringify(fonts));

const raw = path.join(BUILD, "thumbnail-raw.png");
await page.screenshot({ type: "png", path: raw });
await browser.close();
console.log("raw →", raw);

if (process.argv.includes("--final")) {
  const { execFileSync } = await import("node:child_process");
  const final = path.join(OUT, "devpost-thumbnail.png");
  // Lanczos downscale 3000×2000 → 1800×1200 (exact 3:2)
  execFileSync("python3", ["-c", `
from PIL import Image
im = Image.open(${JSON.stringify(raw)}).convert("RGB")
im = im.resize((1800, 1200), Image.LANCZOS)
im.save(${JSON.stringify(final)}, optimize=True)
print("final", im.size)
`], { stdio: "inherit" });
}
