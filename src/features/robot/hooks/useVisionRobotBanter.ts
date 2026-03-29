"use client";

import { useEffect, useRef } from "react";
import type { Expression } from "../types/robot.types";

export type VisionDetectionLite = {
  type?: string;
  label: string;
};

const NO_PERSON_POLLS = 2;
const COOLDOWN_MS = 24_000;

const MSG = {
  noPerson: "Woy mau kemana, jangan tinggalin gua sendiri.",
  neutralFace: "Lagi ngapain sih serius banget hidupnya.",
  smileEyes: "Nih bocah ngapa dah, malah senyum senyum sendirian.",
  wave: "Ngapain halo halo segala, setiap hari juga kita ketemu, udah bosen juga gua liat lu.",
} as const;

function normPersonLabel(label: string) {
  return label.trim().toLowerCase();
}

/**
 * Reaksi otomatis dari deteksi YOLO + MediaPipe saat mik mati.
 * Prioritas: tidak ada orang → marah; ada orang → wave, lalu senyum mata, lalu netral.
 */
export function useVisionRobotBanter(
  detections: VisionDetectionLite[],
  options: {
    enabled: boolean;
    micOn: boolean;
    enqueueSpeak: (text: string) => void;
    setExpression: (e: Expression) => void;
  }
) {
  const { enabled, micOn, enqueueSpeak, setExpression } = options;
  const lastFireRef = useRef<Record<string, number>>({});
  const hadPersonEverRef = useRef(false);
  const noPersonStreakRef = useRef(0);

  useEffect(() => {
    if (!enabled || micOn) return;

    const hasPerson = detections.some(
      (d) => d.type === "object" && normPersonLabel(d.label) === "person"
    );

    if (hasPerson) {
      hadPersonEverRef.current = true;
      noPersonStreakRef.current = 0;
    } else {
      noPersonStreakRef.current += 1;
    }

    const tryFire = (key: string, text: string) => {
      const now = Date.now();
      if (now - (lastFireRef.current[key] || 0) < COOLDOWN_MS) return;
      lastFireRef.current[key] = now;
      enqueueSpeak(text);
    };

    const faces = detections.filter((d) => d.type === "face");
    const hands = detections.filter((d) => d.type === "hand");

    const handWave = hands.some((h) => h.label.includes("wave/hi"));
    const smileEyes = faces.some((f) => f.label.includes("senyum mata"));
    const neutralFace = faces.some(
      (f) =>
        f.label.includes("netral") ||
        f.label.includes("😐") ||
        f.label.trim() === "🙂 wajah"
    );

    if (!hadPersonEverRef.current) {
      if (hasPerson) {
        setExpression("neutral");
        if (handWave) tryFire("wave", MSG.wave);
        else if (smileEyes) tryFire("smile-eyes", MSG.smileEyes);
        else if (neutralFace) tryFire("neutral-face", MSG.neutralFace);
      }
      return;
    }

    if (!hasPerson && noPersonStreakRef.current >= NO_PERSON_POLLS) {
      setExpression("angry");
      tryFire("no-person", MSG.noPerson);
      return;
    }

    if (hasPerson) {
      setExpression("neutral");
      if (handWave) tryFire("wave", MSG.wave);
      else if (smileEyes) tryFire("smile-eyes", MSG.smileEyes);
      else if (neutralFace) tryFire("neutral-face", MSG.neutralFace);
    }
  }, [detections, enabled, micOn, enqueueSpeak, setExpression]);
}
