import { NextRequest } from "next/server";

export const runtime = "nodejs";

/**
 * Proxy streaming LLM ke Go (SSE). Route ini dipakai alih-alih rewrite saja
 * supaya chunk tidak di-buffer oleh proxy dev Next.
 */
export async function POST(request: NextRequest) {
  const backend = process.env.BACKEND_URL?.trim();
  if (!backend) {
    return new Response(JSON.stringify({ error: "BACKEND_URL tidak diset" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }

  const base = backend.replace(/\/$/, "");
  const body = await request.text();
  const upstream = await fetch(`${base}/api/brain/stream`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: request.headers.get("accept") ?? "text/event-stream",
    },
    body,
  });

  const contentType =
    upstream.headers.get("content-type") ?? "text/event-stream";

  return new Response(upstream.body, {
    status: upstream.status,
    headers: {
      "Content-Type": contentType,
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
