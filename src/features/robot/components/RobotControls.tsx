"use client";

import { Expression } from "../types/robot.types";
import { Dispatch, SetStateAction } from "react";

interface ManualControlsProps {
    expression: Expression;
    setExpression: Dispatch<SetStateAction<Expression>>;
    isSpeaking: boolean;
    onExpressionChange: () => void;
}

export default function ManualControls({
    expression,
    setExpression,
    isSpeaking,
    onExpressionChange
}: ManualControlsProps) {
    return (
        <div className="flex flex-wrap justify-center gap-3 max-w-2xl px-4">
            <div className="w-full text-center mb-1">
                <span className="text-xs font-bold text-gray-600 uppercase tracking-widest">Atau ganti ekspresi manual</span>
            </div>
            {(["neutral", "happy", "sad", "angry", "surprised"] as Expression[]).map((exp) => (
                <button
                    key={exp}
                    onClick={() => {
                        onExpressionChange();
                        setExpression(exp);
                    }}
                    className={`capitalize rounded-full px-5 py-2 text-sm font-bold transition-all duration-300 transform active:scale-95 ${expression === exp && !isSpeaking
                        ? "bg-gradient-to-r from-cyan-500 to-blue-600 text-white shadow-[0_0_15px_rgba(6,182,212,0.5)] scale-105 border-transparent"
                        : "bg-gray-800 text-gray-400 hover:bg-gray-700 hover:text-white border border-gray-700 hover:border-gray-500"
                        }`}
                    disabled={isSpeaking}
                >
                    {exp === "neutral" ? "Netral" :
                        exp === "happy" ? "Senang" :
                            exp === "sad" ? "Sedih" :
                                exp === "angry" ? "Marah" :
                                    "Terkejut"}
                </button>
            ))}
        </div>
    );
}
