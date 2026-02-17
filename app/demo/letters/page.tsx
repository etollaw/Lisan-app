"use client";

import { useState } from "react";

import { LETTERS } from "./_data";

export default function LettersDemoPage() {
  const [playing, setPlaying] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, boolean>>({});
  const [showRoman, setShowRoman] = useState(true);

  const playAudio = (id: string, audioSrc: string) => {
    setPlaying(id);

    try {
      const audio = new Audio(audioSrc);

      audio.onerror = () => {
        setErrors((prev) => ({ ...prev, [id]: true }));
      };

      audio
        .play()
        .then(() => {
          setErrors((prev) => {
            const copy = { ...prev };
            delete copy[id];
            return copy;
          });
        })
        .catch(() => {
          setErrors((prev) => ({ ...prev, [id]: true }));
        });
    } catch {
      setErrors((prev) => ({ ...prev, [id]: true }));
    }

    setTimeout(() => setPlaying(null), 1200);
  };

  return (
    <div className="min-h-screen bg-gray-50 p-6">
      <div className="max-w-4xl mx-auto">
        <h1 className="text-2xl font-semibold mb-2">Letters Practice — Lisan Demo</h1>
        <p className="text-sm text-gray-600 mb-4">
          Click a card to hear the letter. Toggle mode below.
        </p>

        {/* Study / Quiz Prep toggle */}
        <div className="flex items-center gap-3 mb-6">
          <button
            onClick={() => setShowRoman(true)}
            className={`px-4 py-2 rounded text-sm font-medium transition ${
              showRoman
                ? "bg-green-600 text-white"
                : "bg-gray-200 text-gray-700 hover:bg-gray-300"
            }`}
          >
            Study
          </button>
          <button
            onClick={() => setShowRoman(false)}
            className={`px-4 py-2 rounded text-sm font-medium transition ${
              !showRoman
                ? "bg-green-600 text-white"
                : "bg-gray-200 text-gray-700 hover:bg-gray-300"
            }`}
          >
            Quiz Prep
          </button>
          <span className="text-xs text-gray-500">
            {showRoman ? "Romanization visible" : "Romanization hidden"}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-4">
          {LETTERS.map((letter) => (
            <button
              key={letter.id}
              onClick={() => playAudio(letter.id, letter.audioSrc)}
              className="flex flex-col items-center justify-center p-4 bg-white rounded-lg shadow-sm border border-gray-200 hover:shadow-md transition"
              aria-pressed={playing === letter.id}
            >
              <div className="text-4xl font-extrabold">{letter.glyph}</div>
              {showRoman && (
                <div className="text-xs text-gray-500 mt-2">{letter.roman}</div>
              )}
              {playing === letter.id && (
                <div className="mt-2 text-xs text-green-600">Playing…</div>
              )}
              {errors[letter.id] && (
                <div className="mt-2 text-xs text-red-600">Missing audio file</div>
              )}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
