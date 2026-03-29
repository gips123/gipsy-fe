"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import RobotFace from "../features/robot/components/RobotFace";
import { useRobotVoice } from "../features/robot/hooks/useRobotVoice";
import { useVoiceBrainSTT } from "../features/robot/hooks/useVoiceBrainSTT";
import { useVisionRobotBanter } from "../features/robot/hooks/useVisionRobotBanter";
import { consumeBrainStream } from "../lib/brainStream";
import type { Expression } from "../features/robot/types/robot.types";

interface VisionDetection {
  type?: string;
  label: string;
}

function coerceExpression(e: string): Expression {
  const allowed: Expression[] = [
    "neutral",
    "happy",
    "sad",
    "angry",
    "surprised",
    "speaking",
  ];
  return allowed.includes(e as Expression) ? (e as Expression) : "neutral";
}

export default function Home() {
  const [robotSoundOn, setRobotSoundOn] = useState(false);

  const {
    expression,
    setExpression,
    isSpeaking,
    speak,
    enqueueSpeak,
    waitForSpeakDone,
    stop,
    unlockRobotAudio,
  } = useRobotVoice("neutral", { soundEnabled: robotSoundOn });

  const [textToSpeak, setTextToSpeak] = useState("");
  const [robotDraft, setRobotDraft] = useState("");
  const [isBrainStreaming, setIsBrainStreaming] = useState(false);
  /** Antrean TTS belum mulai diputar (mis. setelah stream teks selesai, jalur ketik). */
  const [awaitingTtsAudio, setAwaitingTtsAudio] = useState(false);
  const [visionDetections, setVisionDetections] = useState<VisionDetection[]>([]);
  const brainBusyRef = useRef(false);

  useEffect(() => {
    if (isSpeaking) setAwaitingTtsAudio(false);
  }, [isSpeaking]);

  const toggleRobotSound = useCallback(async () => {
    if (robotSoundOn) {
      stop();
      setRobotSoundOn(false);
      return;
    }
    const ok = await unlockRobotAudio();
    if (!ok) {
      window.alert(
        "Audio belum bisa diputar (biasanya browser minta interaksi dulu). Coba lagi atau periksa izin suara untuk situs ini."
      );
      return;
    }
    setRobotSoundOn(true);
  }, [robotSoundOn, stop, unlockRobotAudio]);

  useEffect(() => {
    const id = window.setInterval(async () => {
      try {
        const res = await fetch("/api/vision/detections");
        if (!res.ok) return;
        const data = await res.json();
        setVisionDetections(data.detections || []);
      } catch {
        /* kamera/stream bisa offline */
      }
    }, 5_000);
    return () => clearInterval(id);
  }, []);

  const sendTextToBrain = useCallback(
    async (raw: string) => {
      const t = raw.trim();
      if (!t || isSpeaking || brainBusyRef.current) return;

      brainBusyRef.current = true;
      setIsBrainStreaming(true);
      setRobotDraft("");

      const fallbackJson = async () => {
        const res = await fetch("/api/brain", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: t }),
        });
        if (!res.ok) throw new Error("Brain API error");
        const data = await res.json();
        if (data.emotion) setExpression(coerceExpression(data.emotion));
        await speak(data.response);
        setTextToSpeak("");
      };

      try {
        const { full, emotion } = await consumeBrainStream(
          t,
          (acc) => setRobotDraft(acc),
          { onSpeakableChunk: (chunk) => enqueueSpeak(chunk) }
        );
        setExpression(coerceExpression(emotion));
        setRobotDraft("");
        // LLM stream selesai — hilangkan label "streaming" sebelum TTS selesai (TTS bisa masih antre).
        setIsBrainStreaming(false);
        setAwaitingTtsAudio(true);
        // brainBusyRef tetap true sampai waitForSpeakDone — cegah kirim teks/STT ganda saat robot bicara.
        if (!full.trim()) {
          enqueueSpeak("Tidak ada tanggapan.");
        }
        await waitForSpeakDone();
        setTextToSpeak("");
      } catch (err) {
        console.warn("Stream LLM gagal, pakai /api/brain biasa:", err);
        try {
          await fallbackJson();
        } catch (e2) {
          console.error("Gagal memproses kata:", e2);
          setExpression("sad");
          await speak("Maaf, telinga atau otak saya sedang bermasalah.");
        }
      } finally {
        setAwaitingTtsAudio(false);
        brainBusyRef.current = false;
        setIsBrainStreaming(false);
        setRobotDraft("");
      }
    },
    [isSpeaking, speak, enqueueSpeak, waitForSpeakDone, setExpression]
  );

  const {
    micOn,
    toggleMic,
    liveCaption,
    isTranscribing: isSttWorking,
    isWhisperBusy,
    error: voiceError,
  } = useVoiceBrainSTT({
    isSpeaking,
    onFinalText: sendTextToBrain,
  });

  const busyBrain = isSttWorking || isBrainStreaming;
  const visionBanterEnabled = robotSoundOn && !micOn && !busyBrain && !isSpeaking;

  useVisionRobotBanter(visionDetections, {
    enabled: visionBanterEnabled,
    micOn,
    enqueueSpeak,
    setExpression,
  });

  const handleSpeakForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!textToSpeak.trim() || isSpeaking || isSttWorking || isBrainStreaming) return;
    await sendTextToBrain(textToSpeak);
  };

  const robotFaceLoading =
    !isSpeaking &&
    (isWhisperBusy || isBrainStreaming || awaitingTtsAudio);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-gray-950 p-6 font-sans text-white">
      

      <RobotFace expression={expression} isSpeaking={isSpeaking} isLoading={robotFaceLoading} />

      <div className="w-full max-w-lg mb-4 flex flex-col gap-2 rounded-2xl border border-gray-700 bg-gray-900/70 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-gray-100">Suara</p>
        </div>
        <button
          type="button"
          onClick={() => void toggleRobotSound()}
          className={`shrink-0 rounded-xl px-5 py-2.5 text-sm font-bold transition-all ${
            robotSoundOn
              ? "bg-cyan-600 text-gray-950 hover:bg-cyan-500 shadow-[0_0_18px_rgba(34,211,238,0.35)]"
              : "bg-gray-700 text-gray-200 hover:bg-gray-600 ring-2 ring-gray-600"
          }`}
        >
          {robotSoundOn ? "Matikan suara" : "Nyalakan suara"}
        </button>
      </div>

      {/* {(robotDraft || isBrainStreaming) && (
        <div className="w-full max-w-lg mb-3 rounded-2xl border border-purple-500/30 bg-purple-950/25 px-4 py-3 text-sm text-purple-100/95">
          <p className="text-xs text-purple-400/80 uppercase tracking-wide mb-1">GIPS (streaming)</p>
          <p className="leading-relaxed whitespace-pre-wrap min-h-[1.5rem]">
            {robotDraft || (isBrainStreaming ? "…" : "")}
          </p>
        </div>
      )} */}

      {/* <div className="w-full max-w-lg mb-4 space-y-3">
        {(micOn || liveCaption || isSttWorking || isBrainStreaming) && (
          <div
            className={`rounded-2xl border px-4 py-3 text-sm min-h-[3rem] flex items-center transition-colors ${
              micOn
                ? "border-cyan-600/40 bg-cyan-950/30 text-cyan-100/90"
                : "border-gray-700 bg-gray-900/50 text-gray-400"
            }`}
          >
            {isSttWorking || isBrainStreaming ? (
              <span className="flex items-center gap-2 text-cyan-300/90">
                <span className="h-2 w-2 rounded-full bg-cyan-400 animate-pulse" />
                {isBrainStreaming ? "Otak merespons (streaming)…" : "Mengirim ke Whisper dan otak…"}
              </span>
            ) : liveCaption ? (
              <p className="leading-relaxed">
                <span className="text-gray-500 text-xs uppercase tracking-wide mr-2">Kamu bilang:</span>
                {liveCaption}
              </p>
            ) : micOn ? (
              <p className="text-gray-500 italic">
                Bicara ke mikrofon… jeda 1 detik hening untuk kirim. Tanpa suara 10 detik → mik mati otomatis.
              </p>
            ) : null}
          </div>
        )}
        {voiceError && (
          <p className="text-amber-400/90 text-xs text-center px-2">{voiceError}</p>
        )}
      </div> */}

      <div className="w-full max-w-lg mb-8">
        <form onSubmit={handleSpeakForm} className="flex w-full items-center gap-3 rounded-2xl bg-gray-800/80 p-3 shadow-xl backdrop-blur-sm border border-gray-700/50">
          <button
            type="button"
            onClick={toggleMic}
            disabled={isSpeaking}
            title={
              micOn
                ? "Matikan mikrofon"
                : "Nyalakan mik — teks live; hening 1 detik kirim; 10 detik tanpa suara mati sendiri"
            }
            className={`shrink-0 flex items-center justify-center rounded-xl p-3.5 transition-all ${
              micOn
                ? "bg-red-500/25 text-red-300 ring-2 ring-red-500/50 animate-pulse"
                : "bg-gray-700 text-gray-300 hover:bg-gray-600 hover:text-white"
            } ${isSpeaking ? "opacity-40 cursor-not-allowed" : ""}`}
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
              <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
              <line x1="12" y1="19" x2="12" y2="23" />
              <line x1="8" y1="23" x2="16" y2="23" />
            </svg>
          </button>
          <input
            type="text"
            value={textToSpeak}
            onChange={(e) => setTextToSpeak(e.target.value)}
            placeholder="Opsional: ketik di sini, atau pakai mik…"
            className="w-full flex-1 rounded-xl bg-gray-900 px-5 py-3.5 text-base text-gray-200 outline-none transition-all focus:ring-2 focus:ring-cyan-500/50 placeholder-gray-500"
            disabled={isSpeaking || busyBrain}
            maxLength={180}
          />
          {isSpeaking && (
            <button
              type="button"
              onClick={stop}
              className="p-3.5 rounded-xl transition-all bg-red-500/20 text-red-400 hover:bg-red-500/40"
              title="Hentikan Suara"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="2" ry="2"></rect></svg>
            </button>
          )}
          <button
            type="submit"
            disabled={isSpeaking || busyBrain || !textToSpeak.trim()}
            className={`group flex items-center justify-center rounded-xl p-3.5 transition-all duration-300 ${isSpeaking || busyBrain || !textToSpeak.trim()
              ? "bg-gray-700 text-gray-500 cursor-not-allowed"
              : "bg-cyan-500 text-gray-950 hover:bg-cyan-400 shadow-[0_2px_10px_rgba(6,182,212,0.4)] hover:-translate-y-0.5"
              }`}
            title="Bicara"
          >
            {isSpeaking ? (
              <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="animate-spin text-cyan-400">
                <path d="M21 12a9 9 0 1 1-6.219-8.56"></path>
              </svg>
            ) : (
              <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="transition-transform group-hover:scale-110">
                <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>
                <path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path>
                <path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path>
              </svg>
            )}
          </button>
        </form>
      </div>


    </div>
  );
}
