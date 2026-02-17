"use client";

import { useEffect, useState, useCallback } from "react";

import { LETTERS } from "../_data";

const TOTAL_QUESTIONS = 10;

type SessionState = "idle" | "active" | "complete";

export default function LettersQuizPage() {
  const [sessionState, setSessionState] = useState<SessionState>("idle");
  const [questionIndex, setQuestionIndex] = useState(0);
  const [sessionCorrect, setSessionCorrect] = useState(0);

  const [target, setTarget] = useState<number | null>(null);
  const [choices, setChoices] = useState<number[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [answered, setAnswered] = useState(false);

  const pickQuestion = useCallback(() => {
    const t = Math.floor(Math.random() * LETTERS.length);
    const others = new Set<number>();
    while (others.size < 3) {
      const r = Math.floor(Math.random() * LETTERS.length);
      if (r !== t) others.add(r);
    }
    const arr = Array.from(others).concat(t);
    // Fisher-Yates shuffle
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    setTarget(t);
    setChoices(arr);
    setSelected(null);
    setAnswered(false);
  }, []);

  // Autoplay target audio whenever target changes
  useEffect(() => {
    if (target !== null && sessionState === "active") {
      const audio = new Audio(LETTERS[target].audioSrc);
      audio.play().catch(() => {});
    }
  }, [target, sessionState]);

  const handleStart = () => {
    setSessionState("active");
    setQuestionIndex(0);
    setSessionCorrect(0);
    pickQuestion();
  };

  const handleSelect = (choiceIdx: number) => {
    if (answered || target === null) return;
    setSelected(choiceIdx);
    setAnswered(true);

    if (choices[choiceIdx] === target) {
      setSessionCorrect((prev) => prev + 1);
    }
  };

  const handleNext = () => {
    const nextIndex = questionIndex + 1;
    if (nextIndex >= TOTAL_QUESTIONS) {
      setSessionState("complete");
    } else {
      setQuestionIndex(nextIndex);
      pickQuestion();
    }
  };

  const handleReplay = () => {
    if (target !== null) {
      const audio = new Audio(LETTERS[target].audioSrc);
      audio.play().catch(() => {});
    }
  };

  // ---------- Idle screen ----------
  if (sessionState === "idle") {
    return (
      <div className="min-h-screen bg-gray-50 p-6">
        <div className="max-w-3xl mx-auto">
          <h1 className="text-2xl font-semibold mb-4">Letters Quiz — Lisan Demo</h1>
          <p className="mb-4 text-sm text-gray-600">
            Listen to the audio and pick the correct Amharic letter. {TOTAL_QUESTIONS} questions per session.
          </p>
          <button
            onClick={handleStart}
            className="px-5 py-2 bg-green-600 text-white rounded font-medium hover:bg-green-700 transition"
          >
            Start
          </button>
        </div>
      </div>
    );
  }

  // ---------- Complete screen ----------
  if (sessionState === "complete") {
    return (
      <div className="min-h-screen bg-gray-50 p-6">
        <div className="max-w-3xl mx-auto text-center">
          <h1 className="text-2xl font-semibold mb-4">Session Complete!</h1>
          <p className="text-5xl font-bold mb-2">
            {sessionCorrect} / {TOTAL_QUESTIONS}
          </p>
          <p className="text-sm text-gray-600 mb-6">
            {sessionCorrect === TOTAL_QUESTIONS
              ? "Perfect score! 🎉"
              : sessionCorrect >= 7
              ? "Great job! 👏"
              : "Keep practicing! 💪"}
          </p>
          <button
            onClick={handleStart}
            className="px-5 py-2 bg-green-600 text-white rounded font-medium hover:bg-green-700 transition"
          >
            Restart
          </button>
        </div>
      </div>
    );
  }

  // ---------- Active quiz ----------
  return (
    <div className="min-h-screen bg-gray-50 p-6">
      <div className="max-w-3xl mx-auto">
        <h1 className="text-2xl font-semibold mb-4">Letters Quiz — Lisan Demo</h1>

        {/* Progress bar */}
        <div className="flex items-center justify-between mb-2">
          <div className="text-sm font-medium">
            Question {questionIndex + 1} of {TOTAL_QUESTIONS}
          </div>
          <div className="text-sm font-medium">
            Score: {sessionCorrect} / {TOTAL_QUESTIONS}
          </div>
        </div>
        <div className="w-full bg-gray-200 rounded-full h-2 mb-6">
          <div
            className="bg-green-500 h-2 rounded-full transition-all"
            style={{ width: `${((questionIndex + 1) / TOTAL_QUESTIONS) * 100}%` }}
          />
        </div>

        <p className="text-sm text-gray-600 mb-4">
          🔊 Listen and pick the correct letter
        </p>

        {/* Choices — glyphs only, NO romanization */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
          {choices.map((letterIdx, choiceIdx) => {
            const isSelected = selected === choiceIdx;
            const isCorrect = target !== null && choices[choiceIdx] === target;
            const showResult = answered;

            let ringClass = "";
            if (showResult && isCorrect) {
              ringClass = "ring-2 ring-green-400 bg-green-50";
            } else if (showResult && isSelected && !isCorrect) {
              ringClass = "ring-2 ring-red-400 bg-red-50";
            }

            return (
              <button
                key={choiceIdx}
                onClick={() => handleSelect(choiceIdx)}
                disabled={answered}
                className={`flex flex-col items-center justify-center p-6 bg-white rounded-lg shadow-sm border border-gray-200 hover:shadow-md transition ${ringClass}`}
              >
                <div className="text-4xl font-extrabold">{LETTERS[letterIdx].glyph}</div>
                {showResult && isSelected && isCorrect && (
                  <div className="mt-2 text-xs text-green-600 font-medium">Correct ✓</div>
                )}
                {showResult && isSelected && !isCorrect && (
                  <div className="mt-2 text-xs text-red-600 font-medium">Incorrect ✗</div>
                )}
              </button>
            );
          })}
        </div>

        {/* Controls */}
        <div className="flex items-center gap-3">
          <button
            onClick={handleReplay}
            className="px-4 py-2 bg-blue-600 text-white rounded font-medium hover:bg-blue-700 transition"
          >
            🔊 Replay
          </button>
          <button
            onClick={handleNext}
            disabled={!answered}
            className={`px-4 py-2 rounded font-medium transition ${
              answered
                ? "bg-green-600 text-white hover:bg-green-700"
                : "bg-gray-200 text-gray-400 cursor-not-allowed"
            }`}
          >
            {questionIndex + 1 >= TOTAL_QUESTIONS ? "Finish" : "Next →"}
          </button>
        </div>
      </div>
    </div>
  );
}
