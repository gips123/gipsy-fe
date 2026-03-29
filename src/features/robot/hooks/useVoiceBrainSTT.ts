"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const SILENCE_MS = 1000;
/** Tanpa suara di atas ambang RMS selama ini → mik mati otomatis (harus tekan lagi). */
const MIC_IDLE_AUTO_OFF_MS = 10_000;
const RMS_THRESHOLD = 0.035;
const MIN_AUDIO_BYTES = 8000;
const CHECK_MS = 120;
/** Target RMS setelah gain (sekitar) — auto-gain ringan sebelum rekaman. */
const AGC_TARGET_RMS = 0.055;
/** Jeda setelah TTS selesai sebelum STT/mik aktif lagi (kurangi echo ke mik). */
const POST_TTS_RESUME_MS = 400;

type UseVoiceBrainSTTOptions = {
  isSpeaking: boolean;
  onFinalText: (text: string) => void | Promise<void>;
};

/** Memicu chunk data terakhir sebelum stop agar WebM tidak terputus/corrupt untuk ffmpeg. */
function flushAndStopRecorder(rec: MediaRecorder) {
  if (rec.state !== "recording") return;
  try {
    rec.requestData();
  } catch {
    /* */
  }
  rec.stop();
}

function pickMimeType(): string | undefined {
  if (typeof MediaRecorder === "undefined") return undefined;
  const candidates = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"];
  for (const t of candidates) {
    if (MediaRecorder.isTypeSupported(t)) return t;
  }
  return undefined;
}

function rmsFromAnalyser(analyser: AnalyserNode): number {
  const buf = new Uint8Array(analyser.fftSize);
  analyser.getByteTimeDomainData(buf);
  let s = 0;
  for (let i = 0; i < buf.length; i++) {
    const v = (buf[i] - 128) / 128;
    s += v * v;
  }
  return Math.sqrt(s / buf.length);
}

function getSpeechRecognitionCtor(): (new () => SpeechRecognition) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognition;
    webkitSpeechRecognition?: new () => SpeechRecognition;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export function useVoiceBrainSTT({ isSpeaking, onFinalText }: UseVoiceBrainSTTOptions) {
  const [micOn, setMicOn] = useState(false);
  const [liveCaption, setLiveCaption] = useState("");
  const [isTranscribing, setIsTranscribing] = useState(false);
  /** Hanya saat request ke /api/listen (Whisper) — untuk UI wajah; isTranscribing tetap sampai otak+TTS selesai. */
  const [isWhisperBusy, setIsWhisperBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const wantMicRef = useRef(false);
  const isSpeakingRef = useRef(isSpeaking);
  const streamRef = useRef<MediaStream | null>(null);
  /** Stream yang masuk MediaRecorder (setelah GainNode) — selaras dengan analisis RMS. */
  const recordStreamRef = useRef<MediaStream | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const mimeRef = useRef<string>("audio/webm");
  const lastVoiceAtRef = useRef(0);
  const hadSpeechRef = useRef(false);
  const suppressOnStopRef = useRef(false);
  const checkTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const srRef = useRef<SpeechRecognition | null>(null);
  const committedTranscriptRef = useRef("");
  const onFinalTextRef = useRef(onFinalText);
  const beginRecRef = useRef<() => void>(() => {});
  const isTranscribingRef = useRef(false);
  /** Untuk membedakan transisi TTS selesai vs mik baru dinyalakan. */
  const wasSpeakingRef = useRef(false);

  useEffect(() => {
    isSpeakingRef.current = isSpeaking;
  }, [isSpeaking]);

  useEffect(() => {
    isTranscribingRef.current = isTranscribing;
  }, [isTranscribing]);

  useEffect(() => {
    onFinalTextRef.current = onFinalText;
  }, [onFinalText]);

  const stopSpeechRecognition = useCallback(() => {
    try {
      srRef.current?.stop();
    } catch {
      /* */
    }
    srRef.current = null;
  }, []);

  const cleanupStream = useCallback(() => {
    if (checkTimerRef.current) {
      clearInterval(checkTimerRef.current);
      checkTimerRef.current = null;
    }
    stopSpeechRecognition();
    try {
      recorderRef.current?.stop();
    } catch {
      /* */
    }
    recorderRef.current = null;
    chunksRef.current = [];
    void audioCtxRef.current?.close();
    audioCtxRef.current = null;
    analyserRef.current = null;
    gainNodeRef.current = null;
    recordStreamRef.current?.getTracks().forEach((t) => t.stop());
    recordStreamRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setLiveCaption("");
    committedTranscriptRef.current = "";
    hadSpeechRef.current = false;
    lastVoiceAtRef.current = 0;
  }, [stopSpeechRecognition]);

  const startSpeechRecognition = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;

    stopSpeechRecognition();
    const rec = new Ctor();
    rec.lang = "id-ID";
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (ev: SpeechRecognitionEvent) => {
      let interim = "";
      let finals = "";
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const piece = ev.results[i][0].transcript;
        if (ev.results[i].isFinal) finals += piece;
        else interim += piece;
      }
      if (finals) committedTranscriptRef.current += finals;
      setLiveCaption((committedTranscriptRef.current + interim).trim());
    };
    rec.onerror = () => {};
    rec.onend = () => {
      if (wantMicRef.current && !isSpeakingRef.current && srRef.current === rec) {
        try {
          rec.start();
        } catch {
          /* */
        }
      }
    };
    srRef.current = rec;
    try {
      rec.start();
    } catch {
      /* */
    }
  }, [stopSpeechRecognition]);

  const beginRecorderSegment = useCallback(() => {
    const stream = recordStreamRef.current ?? streamRef.current;
    if (!stream || isSpeakingRef.current) return;
    const mime = mimeRef.current;
    try {
      const rec = mime
        ? new MediaRecorder(stream, { mimeType: mime })
        : new MediaRecorder(stream);
      chunksRef.current = [];
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      rec.onstop = async () => {
        if (suppressOnStopRef.current) {
          suppressOnStopRef.current = false;
          chunksRef.current = [];
          if (wantMicRef.current && !isSpeakingRef.current) beginRecRef.current();
          return;
        }
        const blob = new Blob(chunksRef.current, { type: mime || "audio/webm" });
        chunksRef.current = [];
        if (blob.size < MIN_AUDIO_BYTES) {
          if (wantMicRef.current && !isSpeakingRef.current) beginRecRef.current();
          return;
        }
        setIsTranscribing(true);
        setIsWhisperBusy(true);
        setError(null);
        try {
          const fd = new FormData();
          fd.append("audio", blob, "speech.webm");
          fd.append("language", "id");
          fd.append("model", "small");
          const res = await fetch("/api/listen", { method: "POST", body: fd });
          const rawBody = await res.text();
          if (!res.ok) {
            let msg = rawBody || `STT HTTP ${res.status}`;
            try {
              const j = JSON.parse(rawBody) as { detail?: unknown };
              if (typeof j.detail === "string") msg = j.detail;
              else if (Array.isArray(j.detail))
                msg = j.detail.map((d: { msg?: string }) => d.msg).filter(Boolean).join(" ");
            } catch {
              /* bukan JSON */
            }
            throw new Error(msg);
          }
          let data: { text?: string };
          try {
            data = JSON.parse(rawBody) as { text?: string };
          } catch {
            throw new Error("Jawaban STT bukan JSON — cek proxy / BACKEND_URL.");
          }
          // Hanya teks dari Whisper — hindari mengganti dengan Web Speech (bisa beda & nelantur).
          const text = (data.text || "").trim();
          setIsWhisperBusy(false);
          committedTranscriptRef.current = "";
          setLiveCaption("");
          stopSpeechRecognition();
          if (!text) {
            setError(
              "Suara tidak terbaca (terlalu pendek, sepi, atau difilter). Coba bicara lebih jelas dan lebih lama."
            );
          } else {
            await Promise.resolve(onFinalTextRef.current(text));
          }
          if (wantMicRef.current && !isSpeakingRef.current) startSpeechRecognition();
        } catch (e) {
          console.error(e);
          const fallback =
            e instanceof Error && e.message
              ? e.message
              : "Gagal mengenali suara. Pastikan ai-service (port 8001) jalan dan faster-whisper terpasang.";
          setError(
            fallback.length > 220 ? `${fallback.slice(0, 220)}…` : fallback
          );
        } finally {
          setIsWhisperBusy(false);
          setIsTranscribing(false);
          hadSpeechRef.current = false;
          lastVoiceAtRef.current = Date.now();
          if (wantMicRef.current && !isSpeakingRef.current) beginRecRef.current();
        }
      };
      recorderRef.current = rec;
      // Satu blob per segmen (tanpa timeslice) agar WebM punya EBML/header lengkap;
      // timeslice 200ms sering menghasilkan gabungan chunk yang ffmpeg tolak.
      rec.start();
    } catch (e) {
      console.error(e);
      setError("Tidak bisa memulai perekaman.");
    }
  }, [startSpeechRecognition, stopSpeechRecognition]);

  useEffect(() => {
    beginRecRef.current = beginRecorderSegment;
  }, [beginRecorderSegment]);

  useEffect(() => {
    if (!micOn) {
      wantMicRef.current = false;
      cleanupStream();
      return;
    }

    let cancelled = false;
    wantMicRef.current = true;
    setError(null);

    void (async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            channelCount: 1,
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        const ctx = new AudioContext();
        await ctx.resume();
        audioCtxRef.current = ctx;
        const src = ctx.createMediaStreamSource(stream);
        const gain = ctx.createGain();
        gain.gain.value = 1;
        gainNodeRef.current = gain;
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 1024;
        const dest = ctx.createMediaStreamDestination();
        src.connect(gain);
        gain.connect(analyser);
        gain.connect(dest);
        analyserRef.current = analyser;
        recordStreamRef.current = dest.stream;

        const mime = pickMimeType();
        if (mime) mimeRef.current = mime;

        hadSpeechRef.current = false;
        lastVoiceAtRef.current = Date.now();

        checkTimerRef.current = setInterval(() => {
          if (!analyserRef.current || !wantMicRef.current || isSpeakingRef.current) return;
          const rms = rmsFromAnalyser(analyserRef.current);
          const now = Date.now();
          const gn = gainNodeRef.current;
          if (gn && rms > 0.003 && rms < 0.4) {
            let gv = gn.gain.value;
            if (rms < AGC_TARGET_RMS / 2.4) gv = Math.min(4, gv * 1.06);
            else if (rms > AGC_TARGET_RMS * 2.2) gv = Math.max(0.28, gv * 0.94);
            gn.gain.value = gv;
          }
          if (rms >= RMS_THRESHOLD) {
            lastVoiceAtRef.current = now;
            hadSpeechRef.current = true;
          }
          if (
            hadSpeechRef.current &&
            now - lastVoiceAtRef.current >= SILENCE_MS &&
            recorderRef.current &&
            recorderRef.current.state === "recording"
          ) {
            flushAndStopRecorder(recorderRef.current);
          }
          if (
            !isTranscribingRef.current &&
            now - lastVoiceAtRef.current >= MIC_IDLE_AUTO_OFF_MS
          ) {
            wantMicRef.current = false;
            setMicOn(false);
          }
        }, CHECK_MS);

        if (!isSpeakingRef.current) {
          startSpeechRecognition();
          beginRecRef.current();
        }
      } catch (e) {
        console.error(e);
        setError("Akses mikrofon ditolak atau tidak tersedia.");
        setMicOn(false);
        wantMicRef.current = false;
      }
    })();

    return () => {
      cancelled = true;
      cleanupStream();
    };
    // Hanya ulang saat mic on/off — jangan ikut beginRecorderSegment (hindari putus stream)
  }, [micOn, cleanupStream, startSpeechRecognition]);

  useEffect(() => {
    if (!micOn) {
      wasSpeakingRef.current = false;
      return;
    }
    if (!streamRef.current) return;

    if (isSpeaking) {
      wasSpeakingRef.current = true;
      suppressOnStopRef.current = true;
      try {
        const r = recorderRef.current;
        if (r?.state === "recording") flushAndStopRecorder(r);
        else r?.stop();
      } catch {
        /* */
      }
      stopSpeechRecognition();
      return undefined;
    }

    const resumeListening = () => {
      if (!wantMicRef.current || isSpeakingRef.current) return;
      committedTranscriptRef.current = "";
      setLiveCaption("");
      hadSpeechRef.current = false;
      lastVoiceAtRef.current = Date.now();
      startSpeechRecognition();
      beginRecorderSegment();
    };

    // Baru selesai TTS → tunggu sebentar supaya speaker reda, lalu STT aktif lagi.
    if (wasSpeakingRef.current) {
      wasSpeakingRef.current = false;
      const tid = window.setTimeout(resumeListening, POST_TTS_RESUME_MS);
      return () => clearTimeout(tid);
    }

    resumeListening();
    return undefined;
  }, [isSpeaking, micOn, startSpeechRecognition, beginRecorderSegment, stopSpeechRecognition]);

  const toggleMic = useCallback(() => {
    setMicOn((v) => !v);
  }, []);

  return {
    micOn,
    toggleMic,
    liveCaption,
    isTranscribing,
    isWhisperBusy,
    error,
    setError,
  };
}
