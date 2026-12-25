import type { NextRequest } from "next/server";

/**
 * Runtime proxy from the Next.js app to the FastAPI analytics engine.
 *
 * `ENGINE_INTERNAL_URL` is read per request (not baked in at build time), so
 * the same Docker image works locally (`http://localhost:8000`), in
 * docker-compose (`http://engine:8000`) and on any container host.
 */

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function engineBase(): string {
  return (process.env.ENGINE_INTERNAL_URL || "http://localhost:8000").replace(/\/$/, "");
}

async function proxy(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }): Promise<Response> {
  const { path } = await ctx.params;
  const target = `${engineBase()}/${path.map(encodeURIComponent).join("/")}${req.nextUrl.search}`;

  const headers = new Headers();
  for (const name of ["content-type", "accept", "accept-language"]) {
    const value = req.headers.get(name);
    if (value) headers.set(name, value);
  }

  const init: RequestInit = { method: req.method, headers, cache: "no-store", redirect: "manual" };
  if (req.method !== "GET" && req.method !== "HEAD") {
    init.body = await req.arrayBuffer();
  }

  try {
    const upstream = await fetch(target, init);
    const out = new Headers();
    const contentType = upstream.headers.get("content-type");
    if (contentType) out.set("content-type", contentType);
    const disposition = upstream.headers.get("content-disposition");
    if (disposition) out.set("content-disposition", disposition);
    return new Response(upstream.body, { status: upstream.status, headers: out });
  } catch {
    return Response.json(
      { detail: "Analytics engine unreachable. Start services/engine or rely on the embedded snapshot." },
      { status: 502 },
    );
  }
}

export const GET = proxy;
export const POST = proxy;
export const PUT = proxy;
export const PATCH = proxy;
export const DELETE = proxy;
