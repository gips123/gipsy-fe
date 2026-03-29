import { Expression } from "../types/robot.types";

export const leftEyeClass: Record<Expression, string> = {
    neutral: "h-12 w-12 rounded-full bg-cyan-400 shadow-[0_0_15px_rgba(34,211,238,0.8)]",
    happy: "h-10 w-12 rounded-[50%_50%_10%_10%] bg-cyan-400 shadow-[0_0_15px_rgba(34,211,238,0.8)] -translate-y-1",
    sad: "h-10 w-12 rounded-[10%_10%_50%_50%] bg-cyan-400 shadow-[0_0_15px_rgba(34,211,238,0.8)] translate-y-2 opacity-80",
    angry: "h-6 w-14 rotate-[20deg] rounded-md bg-cyan-400 shadow-[0_0_20px_rgba(34,211,238,0.9)] translate-y-2",
    surprised: "h-16 w-16 rounded-full bg-cyan-400 shadow-[0_0_20px_rgba(34,211,238,0.9)] -translate-y-2",
    speaking: "h-12 w-12 rounded-full bg-cyan-400 shadow-[0_0_20px_rgba(34,211,238,1)]",
};

export const rightEyeClass: Record<Expression, string> = {
    neutral: "h-12 w-12 rounded-full bg-cyan-400 shadow-[0_0_15px_rgba(34,211,238,0.8)]",
    happy: "h-10 w-12 rounded-[50%_50%_10%_10%] bg-cyan-400 shadow-[0_0_15px_rgba(34,211,238,0.8)] -translate-y-1",
    sad: "h-10 w-12 rounded-[10%_10%_50%_50%] bg-cyan-400 shadow-[0_0_15px_rgba(34,211,238,0.8)] translate-y-2 opacity-80",
    angry: "h-6 w-14 -rotate-[20deg] rounded-md bg-cyan-400 shadow-[0_0_20px_rgba(34,211,238,0.9)] translate-y-2",
    surprised: "h-16 w-16 rounded-full bg-cyan-400 shadow-[0_0_20px_rgba(34,211,238,0.9)] -translate-y-2",
    speaking: "h-12 w-12 rounded-full bg-cyan-400 shadow-[0_0_20px_rgba(34,211,238,1)]",
};

/** Sama seperti mata neutral, tinggi lebih pendek — dipakai saat loading/berpikir. */
export const thinkingEyeIdleClass =
    "h-7 w-12 rounded-full bg-cyan-400 shadow-[0_0_15px_rgba(34,211,238,0.8)]";

export const mouthClass: Record<Expression, string> = {
    neutral: "h-2 w-20 rounded-full bg-cyan-400 shadow-[0_0_10px_rgba(34,211,238,0.6)]",
    happy: "h-12 w-24 rounded-[10px_10px_60px_60px] border-b-8 border-cyan-400 bg-transparent shadow-[0_8px_15px_rgba(34,211,238,0.4)] translate-y-1",
    sad: "h-10 w-20 rounded-[60px_60px_10px_10px] border-t-8 border-cyan-400 bg-transparent shadow-[0_-8px_15px_rgba(34,211,238,0.4)] translate-y-3",
    angry: "h-3 w-16 rounded bg-cyan-400 shadow-[0_0_15px_rgba(34,211,238,0.8)] -translate-y-1 scale-x-125",
    surprised: "h-12 w-12 rounded-full border-4 border-cyan-400 bg-black shadow-[0_0_15px_rgba(34,211,238,0.6)] translate-y-2",
    speaking: "h-6 w-16 rounded-full border-2 border-cyan-400 bg-black shadow-[0_0_15px_rgba(34,211,238,0.8)] animate-pulse",
};
