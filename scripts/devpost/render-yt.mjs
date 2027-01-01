// Renders the 16:9 YouTube thumbnail (1280×720) from yt-thumb.html with Playwright (2x supersampled).
// Usage: node render-yt.mjs   → build/devpost/youtube-thumb-raw.png (2560×1440) + docs/devpost/youtube-thumbnail-16x9.png (1280×720)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { execFileSync } from "node:child_process";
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
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
page.on("pageerror", (e) => console.error("PAGEERROR", String(e).slice(0, 300)));
await page.goto(pathToFileURL(path.join(ROOT, "yt-thumb.html")).href, { waitUntil: "load", timeout: 60000 });
await page.evaluate(() => document.fonts.ready);
await page.evaluate(() => Promise.all([
  document.fonts.load('900 104px Inter'),
  document.fonts.load('800 44px Inter'),
  document.fonts.load('700 17px "JetBrains Mono"'),
]));
await page.waitForFunction(() => Array.from(document.images).every((i) => i.complete && i.naturalWidth > 0), null, { timeout: 30000 });
const fonts = await page.evaluate(() => ({ inter: document.fonts.check('900 104px Inter'), mono: document.fonts.check('700 17px "JetBrains Mono"') }));
await page.waitForTimeout(250);
console.log("fonts", JSON.stringify(fonts));

const raw = path.join(BUILD, "youtube-thumb-raw.png");
await page.screenshot({ type: "png", path: raw });
await browser.close();

const final = path.join(OUT, "youtube-thumbnail-16x9.png");
execFileSync("python3", ["-c", `
from PIL import Image
im = Image.open(${JSON.stringify(raw)}).convert("RGB")
im = im.resize((1280, 720), Image.LANCZOS)
im.save(${JSON.stringify(final)}, optimize=True)
print("final", im.size)
`], { stdio: "inherit" });
