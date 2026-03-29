import { NextRequest } from "next/server";

export const runtime = "nodejs";

/**
 * Proxy streaming TTS ke backend — body tidak di-buffer penuh oleh rewrite dev Next,
 * sehingga byte pertama WAV sampai lebih cepat ke browser.
 */
export async function GET(request: NextRequest) {
  const backend = process.env.BACKEND_URL?.trim();
  if (!backend) {
    return new Response(JSON.stringify({ error: "BACKEND_URL tidak diset" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }

  const base = backend.replace(/\/$/, "");
  const src = new URL(request.url);
  const upstream = await fetch(`${base}/api/speak${src.search}`, {
    method: "GET",
    headers: {
      Accept: "audio/wav,*/*",
    },
  });

  const ct = upstream.headers.get("content-type") ?? "audio/wav";
  const cc = upstream.headers.get("cache-control");

  const headers: Record<string, string> = {
    "Content-Type": ct,
    "Cache-Control": cc ?? "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  };

  return new Response(upstream.body, {
    status: upstream.status,
    headers,
  });
}
