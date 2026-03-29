export type ConsumeBrainStreamOptions = {
  /** Segmen dari backend (`speak` SSE) → antre TTS. */
  onSpeakableChunk?: (chunk: string) => void;
};

/**
 * Baca SSE dari POST /api/brain/stream.
 * - `delta` → akumulasi teks UI
 * - `speak` → segmen TTS (ditentukan backend / Python)
 */
export async function consumeBrainStream(
  text: string,
  onDelta: (accumulated: string) => void,
  options?: ConsumeBrainStreamOptions
): Promise<{ full: string; emotion: string }> {
  const res = await fetch("/api/brain/stream", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "text/event-stream",
    },
    body: JSON.stringify({ text }),
  });

  if (!res.ok || !res.body) {
    throw new Error(`brain stream ${res.status}`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let carry = "";
  let acc = "";
  let emotion = "neutral";
  let finalText = "";
  let speakEventCount = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    carry += decoder.decode(value, { stream: true });
    const blocks = carry.split("\n\n");
    carry = blocks.pop() ?? "";
    for (const block of blocks) {
      const dataLine = block
        .split("\n")
        .map((l) => l.trimEnd())
        .find((l) => l.startsWith("data:"));
      if (!dataLine) continue;
      const jsonStr = dataLine.replace(/^data:\s*/, "").trim();
      if (!jsonStr) continue;
      let payload: {
        delta?: string;
        speak?: string;
        done?: boolean;
        emotion?: string;
        full?: string;
        error?: string;
      };
      try {
        payload = JSON.parse(jsonStr) as typeof payload;
      } catch {
        continue;
      }
      if (payload.error) {
        throw new Error(payload.error);
      }
      if (payload.delta) {
        acc += payload.delta;
        onDelta(acc);
      }
      if (
        payload.speak != null &&
        payload.speak !== "" &&
        options?.onSpeakableChunk
      ) {
        speakEventCount += 1;
        options.onSpeakableChunk(payload.speak);
      }
      if (payload.done) {
        if (payload.emotion) emotion = payload.emotion;
        if (payload.full != null && payload.full !== "") {
          finalText = payload.full;
        }
      }
    }
  }

  const full = (finalText || acc).trim();

  // Backend lama tanpa event `speak` → satu TTS dari teks penuh
  if (options?.onSpeakableChunk && speakEventCount === 0 && full) {
    options.onSpeakableChunk(full);
  }

  return { full, emotion };
}
