"use client";

import { Expression } from "../types";
import { leftEyeClass, rightEyeClass, mouthClass } from "./styles";

interface RobotFaceProps {
    expression: Expression;
    isSpeaking: boolean;
}

export default function RobotCanvas({ expression, isSpeaking }: RobotFaceProps) {
    return (
        <div className={`relative mb-8 flex h-72 w-96 flex-col items-center justify-center rounded-[3rem] border-4 border-gray-700 bg-gray-800 shadow-2xl transition-all duration-500 ${isSpeaking ? 'shadow-[0_0_50px_rgba(34,211,238,0.4)] scale-105' : 'hover:shadow-[0_0_40px_rgba(34,211,238,0.2)]'}`}>

            {/* Antennas */}
            <div className="absolute -top-16 left-1/2 flex -translate-x-1/2 flex-col items-center">
                <div className={`h-6 w-6 rounded-full transition-colors duration-500 ${expression === 'angry' ? 'bg-red-500 shadow-[0_0_20px_red]' :
                        expression === 'happy' ? 'bg-green-400 shadow-[0_0_20px_#4ade80]' :
                            expression === 'surprised' ? 'bg-yellow-300 shadow-[0_0_20px_#fde047]' :
                                expression === 'speaking' ? 'bg-cyan-400 shadow-[0_0_25px_#22d3ee] animate-pulse' :
                                    'bg-cyan-400 shadow-[0_0_20px_#22d3ee]'
                    }`}></div>
                <div className="h-10 w-2.5 bg-gradient-to-b from-gray-500 to-gray-700 rounded-sm"></div>
            </div>

            {/* Ears */}
            <div className="absolute -left-6 top-1/2 h-20 w-6 -translate-y-1/2 rounded-l-xl bg-gradient-to-r from-gray-600 to-gray-700 shadow-inner border-y-2 border-l-2 border-gray-500">
                <div className={`absolute left-1/2 top-1/2 h-8 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full ${isSpeaking ? 'bg-cyan-400 shadow-[0_0_10px_#22d3ee] animate-pulse' : 'bg-gray-800'}`}></div>
            </div>
            <div className="absolute -right-6 top-1/2 h-20 w-6 -translate-y-1/2 rounded-r-xl bg-gradient-to-l from-gray-600 to-gray-700 shadow-inner border-y-2 border-r-2 border-gray-500">
                <div className={`absolute left-1/2 top-1/2 h-8 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full ${isSpeaking ? 'bg-cyan-400 shadow-[0_0_10px_#22d3ee] animate-pulse' : 'bg-gray-800'}`}></div>
            </div>

            {/* Screen/Face */}
            <div className="relative flex h-56 w-80 flex-col items-center justify-between rounded-[2.5rem] bg-black p-8 shadow-[inset_0_0_20px_rgba(0,0,0,1)] overflow-hidden border-4 border-gray-900">

                <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(rgba(18,16,16,0)_50%,rgba(0,0,0,0.25)_50%),linear-gradient(90deg,rgba(255,0,0,0.06),rgba(0,255,0,0.02),rgba(0,0,255,0.06))] bg-[length:100%_4px,3px_100%] opacity-30 z-20"></div>

                <div className="absolute -top-20 -left-20 h-64 w-64 rotate-45 bg-white opacity-5 blur-2xl z-20"></div>

                {isSpeaking && (
                    <div className="absolute left-1/2 top-1/3 h-40 w-40 -translate-x-1/2 -translate-y-1/2 bg-cyan-400 opacity-20 blur-[50px] animate-pulse pointer-events-none z-0"></div>
                )}

                {/* Eyes Container */}
                <div className="relative flex w-full justify-around px-2 pt-6 z-10">
                    {/* Left Eye */}
                    <div className="flex h-16 w-16 items-center justify-center">
                        <div className={`transition-all duration-500 ease-in-out ${leftEyeClass[expression]}`}></div>
                    </div>
                    {/* Right Eye */}
                    <div className="flex h-16 w-16 items-center justify-center">
                        <div className={`transition-all duration-500 ease-in-out ${rightEyeClass[expression]}`}></div>
                    </div>
                </div>

                {/* Mouth Container */}
                <div className="relative mb-6 flex h-16 items-center justify-center z-10">
                    {isSpeaking && (
                        <div className="absolute flex items-center justify-center gap-2">
                            <div className="h-2 w-1 animate-[bounce_1s_infinite] rounded-full bg-cyan-500/50"></div>
                            <div className="h-4 w-1 animate-[bounce_1.2s_infinite] rounded-full bg-cyan-400/50"></div>
                            <div className="h-6 w-1 animate-[bounce_0.8s_infinite] rounded-full bg-cyan-300/50"></div>
                            <div className={`transition-all duration-100 ease-in-out ${mouthClass[expression]}`}></div>
                            <div className="h-6 w-1 animate-[bounce_0.9s_infinite] rounded-full bg-cyan-300/50"></div>
                            <div className="h-4 w-1 animate-[bounce_1.1s_infinite] rounded-full bg-cyan-400/50"></div>
                            <div className="h-2 w-1 animate-[bounce_1.3s_infinite] rounded-full bg-cyan-500/50"></div>
                        </div>
                    )}

                    {!isSpeaking && (
                        <div className={`transition-all duration-500 ease-in-out ${mouthClass[expression]}`}></div>
                    )}

                </div>
            </div>
        </div>
    );
}
