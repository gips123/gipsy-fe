"use client";

import { useState } from "react";
import RobotCanvas from "./components/RobotCanvas";
import ManualControls from "./components/ManualControls";
import { useRobotVoice } from "./lib/useRobotVoice";

export default function RobotFace() {
  const { expression, setExpression, isSpeaking, speak, stop } = useRobotVoice("neutral");
  const [textToSpeak, setTextToSpeak] = useState("");

  const handleSpeakForm = (e: React.FormEvent) => {
    e.preventDefault();
    speak(textToSpeak);
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-gray-950 p-6 font-sans text-white">
      <div className="mb-6 text-center">
        <h1 className="mb-2 text-5xl font-extrabold tracking-tight text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 via-blue-500 to-purple-600 drop-shadow-sm">
          Mini Robot
        </h1>
        <p className="text-lg text-gray-400 font-medium">Bicara dan bermain dengan robot!</p>
      </div>

      <RobotCanvas expression={expression} isSpeaking={isSpeaking} />

      <div className="w-full max-w-lg mb-8">
        <form onSubmit={handleSpeakForm} className="flex w-full items-center gap-3 rounded-2xl bg-gray-800/80 p-3 shadow-xl backdrop-blur-sm border border-gray-700/50">
          <input
            type="text"
            value={textToSpeak}
            onChange={(e) => setTextToSpeak(e.target.value)}
            placeholder="Tulis sesuatu untuk diucapkan robot..."
            className="w-full flex-1 rounded-xl bg-gray-900 px-5 py-3.5 text-base text-gray-200 outline-none transition-all focus:ring-2 focus:ring-cyan-500/50 placeholder-gray-500"
            disabled={isSpeaking}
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
            disabled={isSpeaking || !textToSpeak.trim()}
            className={`group flex items-center justify-center rounded-xl p-3.5 transition-all duration-300 ${isSpeaking || !textToSpeak.trim()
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

      <ManualControls
        expression={expression}
        setExpression={setExpression}
        isSpeaking={isSpeaking}
        onExpressionChange={stop}
      />
    </div>
  );
}
