"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowLeftRight,
  CheckCircle2,
  Quote,
  RotateCcw,
  Timer,
  Trash2,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  computeNextProgress,
  selectNextRefresherCard,
  selectNextSrsCard,
} from "@/lib/srs";
import type {
  CardProgress,
  PracticeDirection,
  Rating,
  StudyCard,
  UserPreferences,
  VocabStats,
} from "@/lib/types";
import { formatItalianWithArticle, speakItalian } from "@/lib/wordbank-client";

interface PracticeViewProps {
  deckTitle: string;
  cards: StudyCard[];
  mode: "srs" | "quick" | "refresher";
  progressMap: Record<string, CardProgress>;
  preferences: UserPreferences;
  stats: VocabStats;
  onBack: () => void;
  onUpdatePreferences: (patch: Partial<UserPreferences>) => void;
  onRateCard: (card: StudyCard, rating: Rating, mode: "srs" | "quick") => void;
  onExcludeCard: (cardKey: string) => void;
  onUndoExclude: (cardKey: string) => void;
}

export function PracticeView({
  deckTitle,
  cards,
  mode,
  progressMap,
  preferences,
  stats,
  onBack,
  onUpdatePreferences,
  onRateCard,
  onExcludeCard,
  onUndoExclude,
}: PracticeViewProps) {
  const [revealed, setRevealed] = useState(false);
  const [showExample, setShowExample] = useState(false);
  const [autoFlipSec, setAutoFlipSec] = useState<number>(0);
  const [currentCard, setCurrentCard] = useState<StudyCard | null>(null);
  const [recentKeys, setRecentKeys] = useState<string[]>([]);
  const [sessionRatings, setSessionRatings] = useState<Rating[]>([]);
  const [sessionDone, setSessionDone] = useState(false);
  const [undoKey, setUndoKey] = useState<string | null>(null);
  const undoTimerRef = useRef<number | null>(null);

  const direction: PracticeDirection = preferences.direction;

  const pickNextCard = useCallback(
    (
      nextRecent: string[],
      overrideProgress?: Record<string, CardProgress>,
    ): StudyCard | null => {
      if (cards.length === 0) return null;
      if (mode === "quick") {
        const last = nextRecent[nextRecent.length - 1];
        const candidates =
          cards.length > 1 ? cards.filter((c) => c.cardKey !== last) : cards;
        return candidates[Math.floor(Math.random() * candidates.length)] ?? null;
      }
      if (mode === "refresher") {
        return selectNextRefresherCard(
          cards,
          overrideProgress ?? progressMap,
          nextRecent,
        );
      }
      return selectNextSrsCard(cards, overrideProgress ?? progressMap, nextRecent);
    },
    [cards, mode, progressMap],
  );

  // Pick initial card
  useEffect(() => {
    if (sessionDone) return;
    if (cards.length === 0) {
      setCurrentCard(null);
      return;
    }
    if (!currentCard || !cards.some((c) => c.cardKey === currentCard.cardKey)) {
      setCurrentCard(pickNextCard(recentKeys));
      setRevealed(false);
      setShowExample(false);
    }
  }, [cards, currentCard, pickNextCard, recentKeys, sessionDone]);

  // Optional auto-audio when Italian side appears
  useEffect(() => {
    if (!currentCard || !preferences.autoAudio) return;
    if (direction === "it-en" && !revealed) {
      speakItalian(currentCard.word);
    } else if (direction === "en-it" && revealed) {
      speakItalian(currentCard.word);
    }
  }, [currentCard, revealed, direction, preferences.autoAudio]);

  // Optional auto-flip timer in Quick Review
  useEffect(() => {
    if (mode !== "quick" || autoFlipSec <= 0 || !currentCard || sessionDone) {
      return;
    }
    const timer = window.setTimeout(() => {
      if (!revealed) {
        setRevealed(true);
      } else {
        const nextRecent = [...recentKeys.slice(-8), currentCard.cardKey];
        setRecentKeys(nextRecent);
        setCurrentCard(pickNextCard(nextRecent));
        setRevealed(false);
        setShowExample(false);
      }
    }, autoFlipSec * 1000);
    return () => window.clearTimeout(timer);
  }, [
    mode,
    autoFlipSec,
    currentCard,
    revealed,
    sessionDone,
    recentKeys,
    pickNextCard,
  ]);

  const handleRate = useCallback(
    (rating: Rating) => {
      if (!currentCard) return;
      const rated = currentCard;
      const nextRatings = [...sessionRatings, rating];
      setSessionRatings(nextRatings);

      const optimistic = computeNextProgress({
        cardKey: rated.cardKey,
        source: rated.source,
        cefrLevel: rated.level,
        previous: progressMap[rated.cardKey] ?? null,
        rating,
        maxIntervalDays: preferences.maxIntervalDays,
      });
      const nextProgressMap = { ...progressMap, [rated.cardKey]: optimistic };
      onRateCard(rated, rating, "srs");

      if (nextRatings.length >= preferences.sessionSize) {
        setSessionDone(true);
        setRevealed(false);
        setShowExample(false);
        return;
      }

      const nextRecent =
        mode === "refresher"
          ? [...recentKeys, rated.cardKey]
          : [...recentKeys.slice(-8), rated.cardKey];
      setRecentKeys(nextRecent);
      const nextCard = pickNextCard(nextRecent, nextProgressMap);
      if (!nextCard) {
        setSessionDone(true);
        setRevealed(false);
        setShowExample(false);
        return;
      }
      setCurrentCard(nextCard);
      setRevealed(false);
      setShowExample(false);
    },
    [
      currentCard,
      sessionRatings,
      progressMap,
      onRateCard,
      preferences.maxIntervalDays,
      preferences.sessionSize,
      mode,
      recentKeys,
      pickNextCard,
    ],
  );

  const handleQuickNext = useCallback(() => {
    if (!currentCard) return;
    onRateCard(currentCard, 4, "quick");
    const nextRecent = [...recentKeys.slice(-8), currentCard.cardKey];
    setRecentKeys(nextRecent);
    setCurrentCard(pickNextCard(nextRecent));
    setRevealed(false);
    setShowExample(false);
  }, [currentCard, onRateCard, recentKeys, pickNextCard]);

  const handleExcludeCurrent = useCallback(() => {
    if (!currentCard || currentCard.source !== "wordbank") return;
    const key = currentCard.cardKey;
    onExcludeCard(key);
    setUndoKey(key);
    if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
    undoTimerRef.current = window.setTimeout(() => setUndoKey(null), 5000);
    const nextRecent = [...recentKeys.slice(-8), key];
    setRecentKeys(nextRecent);
    const remaining = cards.filter((c) => c.cardKey !== key);
    setCurrentCard(selectNextSrsCard(remaining, progressMap, nextRecent));
    setRevealed(false);
    setShowExample(false);
  }, [currentCard, onExcludeCard, recentKeys, cards, progressMap]);

  // Keyboard shortcuts: Enter/Space to check, 1-5 to rate, A for audio, E for example
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      if (!currentCard || sessionDone) return;
      if (e.code === "Space" || e.key === "Enter") {
        e.preventDefault();
        if (!revealed) setRevealed(true);
        else if (mode === "quick") handleQuickNext();
      } else if (e.key.toLowerCase() === "a") {
        e.preventDefault();
        speakItalian(currentCard.word);
      } else if (e.key.toLowerCase() === "e" && revealed && currentCard.exampleIt) {
        e.preventDefault();
        setShowExample((v) => !v);
      } else if (
        mode !== "quick" &&
        revealed &&
        ["1", "2", "3", "4", "5"].includes(e.key)
      ) {
        e.preventDefault();
        handleRate(Number(e.key) as Rating);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [currentCard, sessionDone, revealed, mode, handleRate, handleQuickNext]);

  const progressPct = useMemo(() => {
    if (mode === "quick") return 0;
    return Math.min(
      100,
      Math.round((sessionRatings.length / preferences.sessionSize) * 100),
    );
  }, [mode, sessionRatings.length, preferences.sessionSize]);

  if (cards.length === 0) {
    return (
      <div className="py-12 text-center space-y-4">
        <p className="text-sm text-stone-500 dark:text-stone-400">
          No words available in this deck.
        </p>
        <button
          type="button"
          onClick={onBack}
          className="rounded-xl bg-teal-700 text-white px-5 py-2.5 text-sm font-medium"
        >
          Back to deck
        </button>
      </div>
    );
  }

  if (sessionDone) {
    const passed = sessionRatings.filter((r) => r >= 3).length;
    const accuracy =
      sessionRatings.length > 0
        ? Math.round((passed / sessionRatings.length) * 100)
        : 0;
    const counts: Record<Rating, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    for (const r of sessionRatings) counts[r] += 1;

    return (
      <div className="space-y-4 pt-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100"
        >
          <ArrowLeft className="h-4 w-4" />
          {deckTitle}
        </button>

        <div className="rounded-3xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 p-6 text-center space-y-5 shadow-xs">
          <div>
            <div className="mx-auto h-11 w-11 rounded-2xl bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 flex items-center justify-center mb-3">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <h2 className="text-xl font-semibold">Round complete</h2>
            <p className="text-sm text-stone-500 dark:text-stone-400 mt-1">
              {sessionRatings.length} words · {accuracy}% recalled · Knowledge score{" "}
              <strong className="text-stone-900 dark:text-stone-100 tabular-nums">
                {stats.knowledgeScore}
              </strong>
            </p>
          </div>

          <div className="grid grid-cols-5 gap-2">
            {([1, 2, 3, 4, 5] as Rating[]).map((r) => (
              <div
                key={r}
                className="rounded-xl bg-stone-50 dark:bg-stone-950 border border-stone-200/80 dark:border-stone-800 py-2.5"
              >
                <div className="text-base font-semibold tabular-nums">
                  {counts[r]}
                </div>
                <div className="text-[11px] text-stone-400">{r}</div>
              </div>
            ))}
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <button
              type="button"
              onClick={() => {
                setSessionRatings([]);
                setSessionDone(false);
                setRevealed(false);
                setShowExample(false);
                setCurrentCard(pickNextCard(recentKeys));
              }}
              className="flex-1 rounded-xl bg-teal-700 hover:bg-teal-600 text-white font-medium py-3 text-sm inline-flex items-center justify-center gap-2 transition"
            >
              <RotateCcw className="h-4 w-4" />
              Practice again
            </button>
            <button
              type="button"
              onClick={onBack}
              className="flex-1 rounded-xl border border-stone-200 dark:border-stone-700 py-3 text-sm font-medium text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 transition"
            >
              Back to deck
            </button>
          </div>
        </div>
      </div>
    );
  }

  const italianDisplay = currentCard
    ? formatItalianWithArticle(currentCard.word, currentCard.article)
    : "";
  const promptText =
    direction === "en-it" ? currentCard?.translation : italianDisplay;
  const solutionText =
    direction === "en-it" ? italianDisplay : currentCard?.translation;

  return (
    <div className="space-y-4">
      {/* Minimal practice top strip */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-stone-600 hover:text-stone-900 dark:text-stone-300 dark:hover:text-stone-50 truncate"
        >
          <ArrowLeft className="h-4 w-4 shrink-0" />
          <span className="truncate">{deckTitle}</span>
        </button>

        <div className="flex items-center gap-1.5 shrink-0">
          {mode === "quick" && (
            <div className="inline-flex items-center gap-1 rounded-lg bg-stone-200/60 dark:bg-stone-900 px-1.5 py-1 text-[11px]">
              <Timer className="h-3 w-3 text-stone-500" />
              {[0, 3, 5].map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => setAutoFlipSec(sec)}
                  className={`px-1.5 py-0.5 rounded font-medium ${
                    autoFlipSec === sec
                      ? "bg-teal-700 text-white"
                      : "text-stone-500 dark:text-stone-400"
                  }`}
                >
                  {sec === 0 ? "Off" : `${sec}s`}
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={() =>
              onUpdatePreferences({
                direction: direction === "en-it" ? "it-en" : "en-it",
              })
            }
            className="inline-flex items-center gap-1 rounded-lg border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 px-2.5 py-1.5 text-xs font-medium text-stone-600 dark:text-stone-300"
          >
            <ArrowLeftRight className="h-3 w-3 text-teal-600 dark:text-teal-400" />
            {direction === "en-it" ? "EN → IT" : "IT → EN"}
          </button>

          <button
            type="button"
            onClick={() =>
              onUpdatePreferences({ autoAudio: !preferences.autoAudio })
            }
            title={preferences.autoAudio ? "Auto-play audio on" : "Auto-play audio off"}
            className={`rounded-lg border p-1.5 transition ${
              preferences.autoAudio
                ? "border-teal-300 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300"
                : "border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 text-stone-400"
            }`}
          >
            {preferences.autoAudio ? (
              <Volume2 className="h-3.5 w-3.5" />
            ) : (
              <VolumeX className="h-3.5 w-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Linguno-style Prompt Card */}
      {currentCard && (
        <div className="rounded-2xl bg-white dark:bg-stone-900 border border-stone-200/90 dark:border-stone-800 shadow-xs p-4 sm:p-5 space-y-5">
          {/* Thin progress bar at top of card */}
          {mode !== "quick" && (
            <div className="h-1.5 w-full rounded-full bg-stone-100 dark:bg-stone-800 overflow-hidden">
              <div
                className="h-full rounded-full bg-teal-600 dark:bg-teal-400 transition-all duration-300"
                style={{ width: `${Math.max(4, progressPct)}%` }}
              />
            </div>
          )}

          {/* Clean inner prompt box */}
          <div
            role="button"
            tabIndex={0}
            onClick={() => {
              if (!revealed) setRevealed(true);
            }}
            onKeyDown={(e) => {
              if ((e.key === "Enter" || e.key === " ") && !revealed) {
                e.preventDefault();
                setRevealed(true);
              }
            }}
            className={`relative rounded-xl border border-stone-200/80 dark:border-stone-800 bg-stone-50/50 dark:bg-stone-950/50 px-5 py-12 text-center select-none ${
              !revealed ? "cursor-pointer active:bg-stone-100/70 dark:active:bg-stone-900" : ""
            }`}
          >
            <p className="text-2xl sm:text-3xl font-medium tracking-tight text-stone-900 dark:text-stone-50 leading-snug">
              {promptText}
            </p>
            {currentCard.pos && currentCard.pos !== "other" && (
              <span className="absolute bottom-2.5 right-3 text-[11px] font-medium uppercase tracking-wider text-stone-400 dark:text-stone-500">
                {currentCard.pos}
              </span>
            )}
          </div>

          {/* Check button OR Linguno 1–5 rating bar */}
          {!revealed ? (
            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => setRevealed(true)}
                className="w-full sm:w-44 rounded-xl bg-teal-700 hover:bg-teal-600 active:scale-[0.98] text-white font-medium py-3 text-sm transition"
              >
                Check
              </button>
            </div>
          ) : mode === "quick" ? (
            <div className="flex justify-center">
              <button
                type="button"
                onClick={handleQuickNext}
                className="w-full sm:w-44 rounded-xl bg-teal-700 hover:bg-teal-600 active:scale-[0.98] text-white font-medium py-3 text-sm transition"
              >
                Next
              </button>
            </div>
          ) : (
            <div className="max-w-xs mx-auto space-y-2.5">
              {/* Linguno HARD [red -> green] EASY scale bar */}
              <div className="flex items-center gap-2.5">
                <span className="text-[10px] font-semibold tracking-wider text-stone-500 dark:text-stone-400">
                  HARD
                </span>
                <div className="h-1.5 flex-1 rounded-full bg-gradient-to-r from-rose-500 via-amber-400 to-emerald-500" />
                <span className="text-[10px] font-semibold tracking-wider text-stone-500 dark:text-stone-400">
                  EASY
                </span>
              </div>

              {/* Five crisp 1–5 buttons */}
              <div className="grid grid-cols-5 gap-2">
                {([1, 2, 3, 4, 5] as Rating[]).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => handleRate(r)}
                    className="rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-100/90 hover:bg-teal-50 hover:border-teal-400 dark:bg-stone-800 dark:hover:bg-teal-950/60 dark:hover:border-teal-600 active:scale-95 py-3 text-base font-semibold text-stone-800 dark:text-stone-100 tabular-nums transition"
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Linguno-style Separate Solution Card */}
      {currentCard && revealed && (
        <div className="rounded-2xl bg-white dark:bg-stone-900 border border-stone-200/90 dark:border-stone-800 shadow-xs p-4 sm:p-5 space-y-3">
          <p className="text-center text-xs font-medium text-stone-400 dark:text-stone-500">
            Solution
          </p>

          <div className="relative rounded-xl border border-stone-200/80 dark:border-stone-800 bg-stone-50/40 dark:bg-stone-950/50 px-5 py-9 text-center">
            {/* Subtle top-right action icons, just like Linguno */}
            <div className="absolute top-2.5 right-2.5 flex items-center gap-0.5">
              <button
                type="button"
                onClick={() => speakItalian(currentCard.word)}
                aria-label="Play audio"
                title="Listen (A)"
                className="rounded-lg p-1.5 text-stone-400 hover:text-teal-700 dark:hover:text-teal-300 hover:bg-stone-200/60 dark:hover:bg-stone-800 transition"
              >
                <Volume2 className="h-4 w-4" />
              </button>
              {currentCard.exampleIt && (
                <button
                  type="button"
                  onClick={() => setShowExample((v) => !v)}
                  aria-label="Toggle example sentence"
                  title="Example sentence (E)"
                  className={`rounded-lg p-1.5 transition ${
                    showExample
                      ? "text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/60"
                      : "text-stone-400 hover:text-teal-700 dark:hover:text-teal-300 hover:bg-stone-200/60 dark:hover:bg-stone-800"
                  }`}
                >
                  <Quote className="h-4 w-4" />
                </button>
              )}
              {currentCard.source === "wordbank" && (
                <button
                  type="button"
                  onClick={handleExcludeCurrent}
                  aria-label="Skip this word"
                  title="Skip word from WordBank"
                  className="rounded-lg p-1.5 text-stone-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-stone-200/60 dark:hover:bg-stone-800 transition"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>

            <div className="flex items-baseline justify-center gap-2 flex-wrap">
              <span className="text-2xl sm:text-3xl font-semibold tracking-tight text-stone-900 dark:text-stone-50">
                {solutionText}
              </span>
              {currentCard.gender && (
                <span className="text-base italic text-stone-400 dark:text-stone-500">
                  {currentCard.gender}
                </span>
              )}
            </div>

            {showExample && currentCard.exampleIt && (
              <div className="mt-5 pt-4 border-t border-stone-200/70 dark:border-stone-800 text-left space-y-1">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm text-stone-800 dark:text-stone-200">
                    {currentCard.exampleIt}
                  </p>
                  <button
                    type="button"
                    onClick={() => speakItalian(currentCard.exampleIt)}
                    className="shrink-0 p-1 text-stone-400 hover:text-teal-600"
                    aria-label="Listen to example"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                {currentCard.exampleEn && (
                  <p className="text-xs text-stone-500 dark:text-stone-400">
                    {currentCard.exampleEn}
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {undoKey && (
        <div className="flex items-center justify-between rounded-xl bg-stone-900 dark:bg-stone-100 text-stone-50 dark:text-stone-900 px-4 py-2.5 text-xs">
          <span>Word skipped from this deck.</span>
          <button
            type="button"
            onClick={() => {
              onUndoExclude(undoKey);
              setUndoKey(null);
            }}
            className="font-semibold underline underline-offset-2"
          >
            Undo
          </button>
        </div>
      )}
    </div>
  );
}
