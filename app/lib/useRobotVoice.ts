import { useState, useEffect, useRef } from "react";
import { Expression } from "../types";
import { RobotVoiceSynth } from "./robotAudio";

export function useRobotVoice(initialExpression: Expression) {
    const [expression, setExpression] = useState<Expression>(initialExpression);
    const [isSpeaking, setIsSpeaking] = useState(false);
    const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
    const [selectedVoiceIndex, setSelectedVoiceIndex] = useState<number>(0);

    const robotSynthRef = useRef<RobotVoiceSynth | null>(null);

    // Configuration Constants
    const pitch = 1.1;
    const rate = 1.5;
    const useRealRobotAudio = true;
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

    const makeRoboticIndonesian = (text: string): string => {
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
    };

    const speak = async (textToSpeak: string) => {
        if (!textToSpeak.trim() || isSpeaking) return;

        const limitedText = textToSpeak.substring(0, 180);
        const textToProcess = useRealRobotAudio ? makeRoboticIndonesian(limitedText) : limitedText;

        if (useRealRobotAudio) {
            setIsSpeaking(true);
            setExpression("speaking");

            try {
                let langCode = "id";
                if (voices.length > 0 && voices[selectedVoiceIndex]) {
                    const fullLang = voices[selectedVoiceIndex].lang;
                    langCode = fullLang.split("-")[0] || "id";
                }

                const isSlow = rate < 0.7;
                const res = await fetch(`/api/tts?text=${encodeURIComponent(textToProcess)}&lang=${langCode}&slow=${isSlow}`);
                if (!res.ok) throw new Error("TTS fetch failed");

                const arrayBuffer = await res.arrayBuffer();

                let pitchRatio = pitch;
                if (rate > 1.2) {
                    pitchRatio = pitchRatio * (rate * 0.8);
                }
                pitchRatio = Math.max(0.1, Math.min(pitchRatio, 3.0));

                if (robotSynthRef.current) {
                    await robotSynthRef.current.playRoboticSpeech(
                        arrayBuffer,
                        roboticModulation,
                        roboticDistortion,
                        pitchRatio,
                        () => { },
                        () => {
                            setIsSpeaking(false);
                            setExpression("neutral");
                        }
                    );
                }
            } catch (err) {
                console.error(err);
                setIsSpeaking(false);
                setExpression("sad");
                alert("Gagal memuat suara robot asli. Periksa koneksi internet.");
            }

        } else {
            if (typeof window !== "undefined" && "speechSynthesis" in window) {
                window.speechSynthesis.cancel();

                const utterance = new SpeechSynthesisUtterance(textToProcess);
                utterance.pitch = pitch;
                utterance.rate = rate;

                if (voices.length > 0 && voices[selectedVoiceIndex]) {
                    utterance.voice = voices[selectedVoiceIndex];
                }

                utterance.onstart = () => {
                    setIsSpeaking(true);
                    setExpression("speaking");
                };
                utterance.onend = () => {
                    setIsSpeaking(false);
                    setExpression("neutral");
                };
                utterance.onerror = () => {
                    setIsSpeaking(false);
                    setExpression("sad");
                };

                window.speechSynthesis.speak(utterance);
            }
        }
    };

    const stop = () => {
        if (useRealRobotAudio) {
            robotSynthRef.current?.stop();
        } else if (typeof window !== "undefined" && window.speechSynthesis) {
            window.speechSynthesis.cancel();
        }
        setIsSpeaking(false);
    };

    return {
        expression,
        setExpression,
        isSpeaking,
        speak,
        stop
    };
}
