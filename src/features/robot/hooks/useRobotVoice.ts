import { useState, useEffect, useRef, useCallback } from "react";
import { Expression } from "../types/robot.types";
import { RobotVoiceSynth } from "../services/robotAudio";

/** Batas panjang teks per request GET /api/speak (URL); backend sudah potong ~165 per segmen. */
const MAX_TTS_QUERY_CHARS = 2000;
const USE_REAL_ROBOT_AUDIO = true;

type PrefetchState = { text: string; promise: Promise<ArrayBuffer> };

export type UseRobotVoiceOptions = {
    /** false = tidak memutar TTS (deteksi, otak, dll.). Default true. */
    soundEnabled?: boolean;
};

export function useRobotVoice(initialExpression: Expression, options?: UseRobotVoiceOptions) {
    const soundEnabled = options?.soundEnabled ?? true;
    const soundEnabledRef = useRef(soundEnabled);
    soundEnabledRef.current = soundEnabled;

    const [expression, setExpression] = useState<Expression>(initialExpression);
    const [isSpeaking, setIsSpeaking] = useState(false);
    const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
    const [selectedVoiceIndex, setSelectedVoiceIndex] = useState<number>(0);

    const robotSynthRef = useRef<RobotVoiceSynth | null>(null);
    const ttsQueueRef = useRef<string[]>([]);
    const drainingRef = useRef(false);
    const prefetchRef = useRef<PrefetchState | null>(null);

    const pitch = 1.0;
    const rate = 1.4;
    const roboticDistortion = 100;
    const roboticModulation = 100;

    useEffect(() => {
        if (typeof window !== "undefined" && "speechSynthesis" in window) {
            const loadVoices = () => {
                const availableVoices = window.speechSynthesis.getVoices();
                setVoices(availableVoices);
                if (availableVoices.length > 0) {
                    const idVoiceIndex = availableVoices.findIndex(v => v.lang.includes("id-ID") || v.lang.includes("id"));
                    setSelectedVoiceIndex(idVoiceIndex !== -1 ? idVoiceIndex : 0);
                }
            };

            loadVoices();
            window.speechSynthesis.onvoiceschanged = () => loadVoices();
        }

        robotSynthRef.current = new RobotVoiceSynth();

        return () => {
            robotSynthRef.current?.stop();
        };
    }, []);

    const makeRoboticIndonesian = useCallback((text: string): string => {
        if (!text) return "";
        let processed = text.toLowerCase();
        const replacements: Record<string, string> = {
            "aku": "saya", "kamu": "anda", "gak": "tidak", "enggak": "tidak",
            "kalo": "jika", "bisa": "dapat", "udah": "sudah", "aja": "saja",
            "buat": "untuk", "biar": "agar", "gitu": "begitu", "gini": "begini",
            "yaa": "ya", "dong": ".", "deh": ".", "sih": ".", "kok": ".",
            "wkwk": "ha. ha. ha.", "wkwkwk": "ha. ha. ha. ha. ha.", "haha": "ha. ha. ha.",
        };
        for (const [key, value] of Object.entries(replacements)) {
            processed = processed.replace(new RegExp(`\\b${key}\\b`, "g"), value);
        }
        const words = processed.split(" ");
        const withPauses = words.map((word, index) => {
            if (index > 0 && index % 2 === 0 && !/[.,?!]/.test(word)) return word + ",";
            return word;
        }).join(" ");
        return withPauses.replace(/\d/g, (match) => match + ". ");
    }, []);

    /** Unduh audio TTS saja (untuk antrean + prefetch chunk berikutnya). */
    const fetchSpeakBuffer = useCallback(
        async (rawText: string): Promise<ArrayBuffer> => {
            // Samakan dengan teks streaming di UI: jangan "meringkas" lewat ganti kata ke TTS.
            const textToProcess = rawText
                .trim()
                .substring(0, MAX_TTS_QUERY_CHARS)
                .replace(/\s+/g, " ");

            let langCode = "id";
            if (voices.length > 0 && voices[selectedVoiceIndex]) {
                const fullLang = voices[selectedVoiceIndex].lang;
                langCode = fullLang.split("-")[0] || "id";
            }

            const isSlow = rate < 0.7;
            const res = await fetch(
                `/api/speak?text=${encodeURIComponent(textToProcess)}&lang=${langCode}&slow=${isSlow}`,
                { cache: "no-store" }
            );
            if (!res.ok) throw new Error("TTS fetch failed");
            return res.arrayBuffer();
        },
        [voices, selectedVoiceIndex]
    );

    const playArrayBuffer = useCallback(async (arrayBuffer: ArrayBuffer): Promise<void> => {
        let pitchRatio = pitch;
        if (rate > 1.2) {
            pitchRatio = pitchRatio * (rate * 0.8);
        }
        pitchRatio = Math.max(0.1, Math.min(pitchRatio, 3.0));

        if (robotSynthRef.current) {
            await new Promise<void>((resolve) => {
                robotSynthRef
                    .current!.playRoboticSpeech(
                        arrayBuffer,
                        roboticModulation,
                        roboticDistortion,
                        pitchRatio,
                        () => {},
                        () => resolve()
                    )
                    .catch((e) => {
                        console.error(e);
                        resolve();
                    });
            });
        }
    }, []);

    const playOneChunk = useCallback(
        async (rawText: string): Promise<void> => {
            if (USE_REAL_ROBOT_AUDIO) {
                const buf = await fetchSpeakBuffer(rawText);
                await playArrayBuffer(buf);
            } else if (typeof window !== "undefined" && "speechSynthesis" in window) {
                const limitedText = rawText.substring(0, MAX_TTS_QUERY_CHARS);
                const textToProcess = makeRoboticIndonesian(limitedText);
                window.speechSynthesis.cancel();
                await new Promise<void>((resolve) => {
                    const utterance = new SpeechSynthesisUtterance(textToProcess);
                    utterance.pitch = pitch;
                    utterance.rate = rate;
                    if (voices.length > 0 && voices[selectedVoiceIndex]) {
                        utterance.voice = voices[selectedVoiceIndex];
                    }
                    utterance.onend = () => resolve();
                    utterance.onerror = () => resolve();
                    window.speechSynthesis.speak(utterance);
                });
            }
        },
        [fetchSpeakBuffer, playArrayBuffer, makeRoboticIndonesian, voices, selectedVoiceIndex]
    );

    const drainQueue = useCallback(async () => {
        if (!soundEnabledRef.current) {
            ttsQueueRef.current.length = 0;
            prefetchRef.current = null;
            return;
        }
        if (drainingRef.current) return;
        drainingRef.current = true;
        setIsSpeaking(true);
        try {
            let pitchRatio = pitch;
            if (rate > 1.2) {
                pitchRatio = pitchRatio * (rate * 0.8);
            }
            pitchRatio = Math.max(0.1, Math.min(pitchRatio, 3.0));

            if (USE_REAL_ROBOT_AUDIO) {
                // Satu sesi jadwal audio; kalau ada chunk baru saat Promise.all (masih muter), lanjut tanpa stop().
                let sessionStarted = false;
                do {
                    if (ttsQueueRef.current.length === 0) break;
                    if (!sessionStarted) {
                        await robotSynthRef.current?.beginScheduledSession();
                        sessionStarted = true;
                    }
                    const chunkEnded: Promise<void>[] = [];

                    while (ttsQueueRef.current.length > 0) {
                        const piece = ttsQueueRef.current.shift()!;
                        try {
                            const pref = prefetchRef.current;
                            let buf: ArrayBuffer;
                            if (pref && pref.text === piece) {
                                buf = await pref.promise;
                            } else {
                                prefetchRef.current = null;
                                buf = await fetchSpeakBuffer(piece);
                            }
                            prefetchRef.current = null;

                            const upcoming = ttsQueueRef.current[0];
                            if (upcoming) {
                                prefetchRef.current = {
                                    text: upcoming,
                                    promise: fetchSpeakBuffer(upcoming),
                                };
                            }

                            chunkEnded.push(
                                robotSynthRef.current!.enqueueScheduledRoboticSpeech(
                                    buf,
                                    roboticModulation,
                                    roboticDistortion,
                                    pitchRatio
                                )
                            );
                        } catch (err) {
                            console.error(err);
                            prefetchRef.current = null;
                            setExpression("sad");
                        }
                    }

                    if (chunkEnded.length > 0) {
                        await Promise.all(chunkEnded);
                    }
                } while (ttsQueueRef.current.length > 0);
            } else {
                while (ttsQueueRef.current.length > 0) {
                    const piece = ttsQueueRef.current.shift()!;
                    try {
                        prefetchRef.current = null;
                        await playOneChunk(piece);
                    } catch (err) {
                        console.error(err);
                        setExpression("sad");
                    }
                }
            }
        } finally {
            prefetchRef.current = null;
            drainingRef.current = false;
            setIsSpeaking(false);
        }
    }, [fetchSpeakBuffer, playOneChunk, pitch, rate, roboticModulation, roboticDistortion]);

    const speak = useCallback(
        async (textToSpeak: string) => {
            if (!soundEnabledRef.current || !textToSpeak.trim()) return;
            if (drainingRef.current || ttsQueueRef.current.length > 0) return;

            const t = textToSpeak.trim();
            ttsQueueRef.current.push(t);
            if (USE_REAL_ROBOT_AUDIO) {
                prefetchRef.current = { text: t, promise: fetchSpeakBuffer(t) };
            }
            await drainQueue();
        },
        [drainQueue, fetchSpeakBuffer]
    );

    const enqueueSpeak = useCallback(
        (textToSpeak: string) => {
            if (!soundEnabledRef.current) return;
            const t = textToSpeak.trim().substring(0, MAX_TTS_QUERY_CHARS);
            if (!t) return;
            const wasEmpty = ttsQueueRef.current.length === 0;
            ttsQueueRef.current.push(t);
            if (wasEmpty && USE_REAL_ROBOT_AUDIO) {
                prefetchRef.current = { text: t, promise: fetchSpeakBuffer(t) };
            }
            void drainQueue();
        },
        [drainQueue, fetchSpeakBuffer]
    );

    const waitForSpeakDone = useCallback(async () => {
        const deadline = Date.now() + 120_000;
        while (Date.now() < deadline) {
            if (!drainingRef.current && ttsQueueRef.current.length === 0) {
                return;
            }
            await new Promise((r) => setTimeout(r, 40));
        }
        // Cegah UI/mik terkunci jika promise TTS terjadwal tidak pernah resolve
        robotSynthRef.current?.stop();
        drainingRef.current = false;
        ttsQueueRef.current.length = 0;
        prefetchRef.current = null;
        setIsSpeaking(false);
    }, []);

    const stop = useCallback(() => {
        ttsQueueRef.current.length = 0;
        prefetchRef.current = null;
        if (USE_REAL_ROBOT_AUDIO) {
            robotSynthRef.current?.stop();
        } else if (typeof window !== "undefined" && window.speechSynthesis) {
            window.speechSynthesis.cancel();
        }
        setIsSpeaking(false);
        drainingRef.current = false;
    }, []);

    const unlockRobotAudio = useCallback(async (): Promise<boolean> => {
        if (!robotSynthRef.current) return false;
        return robotSynthRef.current.unlockAudio();
    }, []);

    return {
        expression,
        setExpression,
        isSpeaking,
        speak,
        enqueueSpeak,
        waitForSpeakDone,
        stop,
        unlockRobotAudio,
    };
}
