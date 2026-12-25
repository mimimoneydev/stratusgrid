# Hosting the live demo

StratusGrid is two services: the FastAPI analytics engine (`services/engine`) and the Next.js app (`apps/web`). The frontend proxies `/engine/*` to the engine via `ENGINE_INTERNAL_URL`, and falls back to the embedded aggregate snapshot if the engine is unreachable. That means **the site is still fully explorable even if only the static frontend is deployed** — the AI analyst and What-If counter-strat simply answer from the offline snapshot.

Pick whichever option fits your accounts.

## Option A — one container host (recommended, ~10 minutes)

Works on any host that runs Docker Compose (Fly.io Machines, Render, Railway, a small VPS, Coolify, etc.).

```bash
# from the repository root
docker compose up --build -d
# web  → http://localhost:3000
# api  → http://localhost:8000/docs
```

Then put the host's HTTPS URL in front of port 3000.

### Render (Blueprint)

1. Push the repo to GitHub (already done: `mimimoneydev/stratusgrid`).
2. Render → **New → Blueprint** → select the repo.
3. Render reads `render.yaml` (repo root): it creates `stratusgrid-engine` (Docker, `services/engine/Dockerfile`) and `stratusgrid-web` (Docker, `apps/web/Dockerfile`) and wires `ENGINE_INTERNAL_URL=http://stratusgrid-engine:8000`.
4. After the first deploy, copy the `stratusgrid-web` URL (e.g. `https://stratusgrid-web.onrender.com`) into the Devpost form.

### Fly.io

```bash
# from the repository root
fly launch --config deploy/fly/engine.fly.toml --no-deploy
fly deploy . --config deploy/fly/engine.fly.toml
fly launch --config deploy/fly/web.fly.toml --no-deploy
fly deploy . --config deploy/fly/web.fly.toml
```

`deploy/fly/*.toml` are minimal templates; adjust app names and regions to taste. `ENGINE_INTERNAL_URL` is read by the Next.js proxy route at request time, so changing it needs only a restart, not a rebuild.

### Railway / VPS

- Create two services from the same repo: one with Dockerfile `services/engine/Dockerfile`, one with `apps/web/Dockerfile`.
- Set `ENGINE_INTERNAL_URL` on the web service to the engine's private URL (e.g. `http://stratusgrid-engine.railway.internal:8000`).
- Expose port `3000` on the web service.

## Option B — Vercel frontend + any engine host

1. Deploy the engine anywhere that runs a container (Fly.io / Render / Railway) and note its public HTTPS URL, e.g. `https://stratusgrid-engine.fly.dev`.
2. Import the repo into Vercel with **Root Directory = `apps/web`**.
3. Add environment variable `ENGINE_INTERNAL_URL = https://stratusgrid-engine.fly.dev` to the Vercel project (Production + Preview).
4. Deploy. `next.config.mjs` rewrites `/engine/:path*` to the engine, so the browser only talks to the Vercel domain.

If you skip step 1 entirely, the Vercel deployment still works in **offline snapshot** mode — the provenance badge shows `OFFICIAL GRID DATA`, the top-right badge shows `SNAPSHOT`, and every real-GRID view, Coach Mode step and the analyst answer from the embedded bundle.

## Post-deploy checklist

```bash
# 1. Engine health
curl -s https://<engine-host>/api/health | jq '{status, matches_loaded, total_events}'

# 2. Real-GRID overview through the web proxy
curl -s https://<web-host>/engine/api/grid/overview | jq '.coverage'

# 3. Grounded analyst
curl -s -X POST https://<web-host>/engine/api/grid/analyst/query \
  -H 'content-type: application/json' \
  -d '{"question":"How should Cloud9 counter Team Liquid Visa on fracture?"}' | jq '{team, map, intent, citations: (.citations|length)}'

# 4. Pages
for p in / /war-room /dossier /ai-workflow; do curl -s -o /dev/null -w "$p %{http_code}\n" https://<web-host>$p; done
```

Then open the site in a private window, confirm the top-right badge reads **ENGINE LIVE**, and run the Coach Mode flow once before pasting the URL into Devpost.

## Environment variables

| Variable | Service | Default | Purpose |
| --- | --- | --- | --- |
| `ENGINE_INTERNAL_URL` | web | `http://localhost:8000` | Where Next.js proxies `/engine/*` (set to the engine's URL in production) |
| `OPENAI_API_KEY` | engine | empty | Optional. Enables LLM rewriting of grounded analyst drafts; empty = deterministic engine |
| `OPENAI_MODEL` | engine | `gpt-4o-mini` | Model used when a key is present |
| `OPENAI_BASE_URL` | engine | `https://api.openai.com/v1` | OpenAI-compatible base URL |
| `CORS_ORIGINS` | engine | `*` | Allowed browser origins for direct engine calls |
| `STRATUSGRID_MAX_UPLOAD_MB` | engine | `60` | Max compressed upload size |
| `STRATUSGRID_MAX_DECOMPRESSED_MB` | engine | `300` | Max decompressed `.zst` size |
