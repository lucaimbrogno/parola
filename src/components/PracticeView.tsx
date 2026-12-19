"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeftRight,
  CheckCircle2,
  Eye,
  Flame,
  RotateCcw,
  Sparkles,
  Timer,
  Trash2,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  computeNextProgress,
  formatIntervalHint,
  isProblemWord,
  RATING_META,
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

export type QuickScope =
  | { kind: "active" }
  | { kind: "problem" }
  | { kind: "list"; listId: string; listName: string };

interface PracticeViewProps {
  pool: StudyCard[];
  problemCards: StudyCard[];
  customListCardsByListId: Record<string, StudyCard[]>;
  progressMap: Record<string, CardProgress>;
  preferences: UserPreferences;
  stats: VocabStats;
  loadingPool: boolean;
  initialMode?: "srs" | "quick";
  initialQuickScope?: QuickScope;
  onUpdatePreferences: (patch: Partial<UserPreferences>) => void;
  onRateCard: (card: StudyCard, rating: Rating, mode: "srs" | "quick") => void;
  onExcludeCard: (cardKey: string) => void;
  onUndoExclude: (cardKey: string) => void;
  onOpenLists: () => void;
}

const RATING_BUTTON_STYLES: Record<Rating, string> = {
  1: "bg-rose-50 hover:bg-rose-100 active:bg-rose-200 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:hover:bg-rose-950 dark:text-rose-300 dark:border-rose-900/80",
  2: "bg-orange-50 hover:bg-orange-100 active:bg-orange-200 text-orange-700 border-orange-200 dark:bg-orange-950/50 dark:hover:bg-orange-950 dark:text-orange-300 dark:border-orange-900/80",
  3: "bg-amber-50 hover:bg-amber-100 active:bg-amber-200 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:hover:bg-amber-950 dark:text-amber-300 dark:border-amber-900/80",
  4: "bg-teal-50 hover:bg-teal-100 active:bg-teal-200 text-teal-800 border-teal-200 dark:bg-teal-950/50 dark:hover:bg-teal-950 dark:text-teal-300 dark:border-teal-900/80",
  5: "bg-emerald-50 hover:bg-emerald-100 active:bg-emerald-200 text-emerald-800 border-emerald-200 dark:bg-emerald-950/50 dark:hover:bg-emerald-950 dark:text-emerald-300 dark:border-emerald-900/80",
};

export function PracticeView({
  pool,
  problemCards,
  customListCardsByListId,
  progressMap,
  preferences,
  stats,
  loadingPool,
  initialMode = "srs",
  initialQuickScope = { kind: "active" },
  onUpdatePreferences,
  onRateCard,
  onExcludeCard,
  onUndoExclude,
  onOpenLists,
}: PracticeViewProps) {
  const [mode, setMode] = useState<"srs" | "quick">(initialMode);
  const [quickScope, setQuickScope] = useState<QuickScope>(initialQuickScope);
  const [autoFlipSec, setAutoFlipSec] = useState<number>(0); // 0 = off
  const [revealed, setRevealed] = useState(false);
  const [currentCard, setCurrentCard] = useState<StudyCard | null>(null);
  const [recentKeys, setRecentKeys] = useState<string[]>([]);
  const [sessionRatings, setSessionRatings] = useState<Rating[]>([]);
  const [sessionDone, setSessionDone] = useState(false);
  const [undoKey, setUndoKey] = useState<string | null>(null);
  const undoTimerRef = useRef<number | null>(null);

  // Sync external triggers (e.g. clicking "Quick review Problem Words" from Lists tab)
  useEffect(() => {
    setMode(initialMode);
    setQuickScope(initialQuickScope);
    setCurrentCard(null);
    setRevealed(false);
    setSessionDone(false);
    setSessionRatings([]);
  }, [initialMode, initialQuickScope]);

  const activeQuickPool = useMemo(() => {
    if (quickScope.kind === "problem") return problemCards;
    if (quickScope.kind === "list") {
      return customListCardsByListId[quickScope.listId] ?? [];
    }
    return pool;
  }, [quickScope, problemCards, customListCardsByListId, pool]);

  const dueCount = useMemo(() => {
    const nowMs = Date.now();
    let count = 0;
    for (const c of pool) {
      const p = progressMap[c.cardKey];
      if (p && new Date(p.dueAt).getTime() <= nowMs) count += 1;
    }
    return count;
  }, [pool, progressMap]);

  const pickNextCard = useCallback(
    (
      nextRecent: string[],
      overrideProgress?: Record<string, CardProgress>,
    ): StudyCard | null => {
      if (mode === "quick") {
        if (activeQuickPool.length === 0) return null;
        const last = nextRecent[nextRecent.length - 1];
        const candidates =
          activeQuickPool.length > 1
            ? activeQuickPool.filter((c) => c.cardKey !== last)
            : activeQuickPool;
        return candidates[Math.floor(Math.random() * candidates.length)] ?? null;
      }
      return selectNextSrsCard(
        pool,
        overrideProgress ?? progressMap,
        nextRecent,
      );
    },
    [mode, activeQuickPool, pool, progressMap],
  );

  // Pick initial card when pool loads or current card disappears
  useEffect(() => {
    if (loadingPool || sessionDone) return;
    const sourcePool = mode === "quick" ? activeQuickPool : pool;
    if (sourcePool.length === 0) {
      setCurrentCard(null);
      return;
    }
    if (
      !currentCard ||
      !sourcePool.some((c) => c.cardKey === currentCard.cardKey)
    ) {
      const next = pickNextCard(recentKeys);
      setCurrentCard(next);
      setRevealed(false);
    }
  }, [
    loadingPool,
    sessionDone,
    mode,
    activeQuickPool,
    pool,
    currentCard,
    pickNextCard,
    recentKeys,
  ]);

  const direction: PracticeDirection = preferences.direction;

  // Optional auto-audio when Italian side is shown
  useEffect(() => {
    if (!currentCard || !preferences.autoAudio) return;
    if (direction === "it-en" && !revealed) {
      speakItalian(currentCard.word);
    } else if (direction === "en-it" && revealed) {
      speakItalian(currentCard.word);
    }
  }, [currentCard, revealed, direction, preferences.autoAudio]);

  // Optional auto-flip timer in Quick Review mode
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

      // Optimistic local progress so the immediately picked next card respects the new schedule
      const optimistic = computeNextProgress({
        cardKey: rated.cardKey,
        source: rated.source,
        cefrLevel: rated.level,
        previous: progressMap[rated.cardKey] ?? null,
        rating,
      });
      const nextProgressMap = { ...progressMap, [rated.cardKey]: optimistic };
      onRateCard(rated, rating, "srs");

      if (nextRatings.length >= preferences.sessionSize) {
        setSessionDone(true);
        setRevealed(false);
        return;
      }

      const nextRecent = [...recentKeys.slice(-8), rated.cardKey];
      setRecentKeys(nextRecent);
      setCurrentCard(pickNextCard(nextRecent, nextProgressMap));
      setRevealed(false);
    },
    [
      currentCard,
      sessionRatings,
      progressMap,
      onRateCard,
      preferences.sessionSize,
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
    const remaining = pool.filter((c) => c.cardKey !== key);
    setCurrentCard(
      selectNextSrsCard(remaining, progressMap, nextRecent) ?? null,
    );
    setRevealed(false);
  }, [currentCard, onExcludeCard, recentKeys, pool, progressMap]);

  // Keyboard shortcuts on desktop: Space to reveal, 1-5 to rate, A for audio
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (!currentCard || sessionDone) return;
      if (e.code === "Space" || e.key === "Enter") {
        e.preventDefault();
        if (!revealed) {
          setRevealed(true);
        } else if (mode === "quick") {
          handleQuickNext();
        }
      } else if (e.key.toLowerCase() === "a") {
        e.preventDefault();
        speakItalian(currentCard.word);
      } else if (
        mode === "srs" &&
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

  const intervalHints = useMemo(() => {
    if (!currentCard) return null;
    const prev = progressMap[currentCard.cardKey] ?? null;
    const hints: Record<Rating, string> = {
      1: "",
      2: "",
      3: "",
      4: "",
      5: "",
    };
    for (const r of [1, 2, 3, 4, 5] as Rating[]) {
      const next = computeNextProgress({
        cardKey: currentCard.cardKey,
        source: currentCard.source,
        cefrLevel: currentCard.level,
        previous: prev,
        rating: r,
      });
      hints[r] = formatIntervalHint(next.intervalDays);
    }
    return hints;
  }, [currentCard, progressMap]);

  function startNewSession() {
    setSessionRatings([]);
    setSessionDone(false);
    setRevealed(false);
    setCurrentCard(pickNextCard(recentKeys));
  }

  // Empty state if user disabled all levels & has no active custom words
  if (!loadingPool && (mode === "quick" ? activeQuickPool.length === 0 : pool.length === 0)) {
    return (
      <div className="flex flex-col items-center justify-center text-center py-16 px-4">
        <div className="h-14 w-14 rounded-2xl bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 flex items-center justify-center mb-4">
          <Sparkles className="h-7 w-7" />
        </div>
        <h2 className="text-lg font-semibold mb-1.5">
          {quickScope.kind === "problem"
            ? "No problem words right now"
            : "No words selected yet"}
        </h2>
        <p className="text-sm text-stone-500 dark:text-stone-400 max-w-xs mb-5">
          {quickScope.kind === "problem"
            ? "Words you rate 1 or 2 will show up here for extra practice."
            : "Turn on at least one Italian CEFR level or custom word list to start practicing."}
        </p>
        {quickScope.kind !== "active" ? (
          <button
            type="button"
            onClick={() => {
              setMode("srs");
              setQuickScope({ kind: "active" });
            }}
            className="rounded-xl bg-teal-700 text-white px-5 py-2.5 text-sm font-medium"
          >
            Back to main practice
          </button>
        ) : (
          <button
            type="button"
            onClick={onOpenLists}
            className="rounded-xl bg-teal-700 text-white px-5 py-2.5 text-sm font-medium"
          >
            Choose word lists
          </button>
        )}
      </div>
    );
  }

  // Session complete summary
  if (sessionDone) {
    const passed = sessionRatings.filter((r) => r >= 3).length;
    const accuracy =
      sessionRatings.length > 0
        ? Math.round((passed / sessionRatings.length) * 100)
        : 0;
    const counts: Record<Rating, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    for (const r of sessionRatings) counts[r] += 1;

    return (
      <div className="py-6">
        <div className="rounded-3xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 shadow-xs p-6 text-center">
          <div className="mx-auto h-12 w-12 rounded-2xl bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 flex items-center justify-center mb-3">
            <CheckCircle2 className="h-6 w-6" />
          </div>
          <h2 className="text-xl font-semibold tracking-tight">Round complete</h2>
          <p className="text-sm text-stone-500 dark:text-stone-400 mt-1">
            {sessionRatings.length} words reviewed · {accuracy}% recalled
          </p>

          <div className="grid grid-cols-5 gap-2 my-6">
            {([1, 2, 3, 4, 5] as Rating[]).map((r) => (
              <div
                key={r}
                className="rounded-2xl bg-stone-50 dark:bg-stone-950 border border-stone-200/80 dark:border-stone-800 py-3 px-1"
              >
                <div className="text-lg font-semibold tabular-nums">
                  {counts[r]}
                </div>
                <div className="text-[11px] text-stone-500 dark:text-stone-400">
                  {r} · {RATING_META[r].shortLabel}
                </div>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-center gap-6 text-xs text-stone-500 dark:text-stone-400 mb-6">
            <span>
              Knowledge score:{" "}
              <strong className="text-stone-900 dark:text-stone-100 tabular-nums">
                {stats.knowledgeScore}
              </strong>
            </span>
            <span className="inline-flex items-center gap-1">
              <Flame className="h-3.5 w-3.5 text-amber-500" />
              <strong className="text-stone-900 dark:text-stone-100 tabular-nums">
                {stats.dailyStreak}
              </strong>{" "}
              day streak
            </span>
          </div>

          <button
            type="button"
            onClick={startNewSession}
            className="w-full rounded-2xl bg-teal-700 hover:bg-teal-600 active:scale-[0.99] text-white font-medium py-3.5 text-sm transition inline-flex items-center justify-center gap-2"
          >
            <RotateCcw className="h-4 w-4" />
            Practice another {preferences.sessionSize} words
          </button>
        </div>
      </div>
    );
  }

  const cardProgress = currentCard ? progressMap[currentCard.cardKey] : null;
  const isCardProblem = cardProgress ? isProblemWord(cardProgress) : false;
  const italianDisplay = currentCard
    ? formatItalianWithArticle(currentCard.word, currentCard.article)
    : "";

  const frontText =
    direction === "en-it" ? currentCard?.translation : italianDisplay;
  const backMainText =
    direction === "en-it" ? italianDisplay : currentCard?.translation;

  const progressPct =
    mode === "srs"
      ? Math.min(
          100,
          Math.round((sessionRatings.length / preferences.sessionSize) * 100),
        )
      : 0;

  return (
    <div className="flex flex-col min-h-[calc(100dvh-10.5rem)] justify-between gap-4">
      {/* Compact control bar */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="inline-flex p-0.5 rounded-xl bg-stone-200/70 dark:bg-stone-900 border border-stone-200 dark:border-stone-800 text-xs font-medium">
            <button
              type="button"
              onClick={() => {
                setMode("srs");
                setQuickScope({ kind: "active" });
                setRevealed(false);
              }}
              className={`px-3 py-1.5 rounded-[10px] transition ${
                mode === "srs"
                  ? "bg-white dark:bg-stone-800 text-stone-900 dark:text-stone-50 shadow-xs"
                  : "text-stone-500 dark:text-stone-400"
              }`}
            >
              Spaced {dueCount > 0 ? `(${dueCount})` : ""}
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("quick");
                setRevealed(false);
              }}
              className={`px-3 py-1.5 rounded-[10px] transition ${
                mode === "quick"
                  ? "bg-white dark:bg-stone-800 text-stone-900 dark:text-stone-50 shadow-xs"
                  : "text-stone-500 dark:text-stone-400"
              }`}
            >
              Quick review
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                onUpdatePreferences({
                  direction: direction === "en-it" ? "it-en" : "en-it",
                })
              }
              title="Switch flashcard direction"
              className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 px-2.5 py-1.5 text-xs font-medium text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 transition"
            >
              <ArrowLeftRight className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
              {direction === "en-it" ? "EN → IT" : "IT → EN"}
            </button>

            <button
              type="button"
              onClick={() =>
                onUpdatePreferences({ autoAudio: !preferences.autoAudio })
              }
              title={
                preferences.autoAudio
                  ? "Auto-play Italian audio: On"
                  : "Auto-play Italian audio: Off"
              }
              className={`inline-flex items-center justify-center rounded-xl border p-1.5 transition ${
                preferences.autoAudio
                  ? "border-teal-300 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300"
                  : "border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 text-stone-500 dark:text-stone-400"
              }`}
            >
              {preferences.autoAudio ? (
                <Volume2 className="h-4 w-4" />
              ) : (
                <VolumeX className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>

        {/* Session progress bar (SRS) or Quick Review scope/timer strip */}
        {mode === "srs" ? (
          <div className="flex items-center gap-3">
            <div className="h-1.5 flex-1 rounded-full bg-stone-200 dark:bg-stone-800 overflow-hidden">
              <div
                className="h-full rounded-full bg-teal-600 dark:bg-teal-400 transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <span className="text-xs font-medium text-stone-500 dark:text-stone-400 tabular-nums">
              {sessionRatings.length}/{preferences.sessionSize}
            </span>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2 text-xs text-stone-500 dark:text-stone-400">
            <span className="truncate">
              Deck:{" "}
              <strong className="text-stone-800 dark:text-stone-200">
                {quickScope.kind === "problem"
                  ? `Problem words (${activeQuickPool.length})`
                  : quickScope.kind === "list"
                    ? `${quickScope.listName} (${activeQuickPool.length})`
                    : `Active pool (${activeQuickPool.length})`}
              </strong>
            </span>
            <div className="inline-flex items-center gap-1">
              <Timer className="h-3.5 w-3.5" />
              {[0, 3, 5, 8].map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => setAutoFlipSec(sec)}
                  className={`px-2 py-0.5 rounded-lg text-[11px] font-medium transition ${
                    autoFlipSec === sec
                      ? "bg-teal-700 text-white"
                      : "bg-stone-200/70 dark:bg-stone-800 text-stone-600 dark:text-stone-300"
                  }`}
                >
                  {sec === 0 ? "Off" : `${sec}s`}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Flashcard surface */}
      {loadingPool || !currentCard ? (
        <div className="flex-1 flex items-center justify-center">
          <div className="w-full h-72 rounded-3xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 animate-pulse" />
        </div>
      ) : (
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
          className={`relative flex-1 flex flex-col justify-between rounded-3xl bg-white dark:bg-stone-900 border border-stone-200/90 dark:border-stone-800 shadow-xs p-5 sm:p-7 transition ${
            !revealed ? "cursor-pointer active:scale-[0.995]" : ""
          }`}
        >
          {/* Card badges row */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 flex-wrap">
              {currentCard.level ? (
                <span className="inline-flex items-center rounded-lg bg-teal-50 dark:bg-teal-950/70 text-teal-800 dark:text-teal-300 px-2 py-0.5 text-xs font-semibold">
                  {currentCard.level}
                </span>
              ) : (
                <span className="inline-flex items-center rounded-lg bg-indigo-50 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 px-2 py-0.5 text-xs font-medium">
                  {currentCard.listName || "Custom"}
                </span>
              )}
              {currentCard.pos && currentCard.pos !== "other" && (
                <span className="inline-flex items-center rounded-lg bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 px-2 py-0.5 text-xs">
                  {currentCard.pos}
                </span>
              )}
              {isCardProblem && (
                <span className="inline-flex items-center rounded-lg bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 px-2 py-0.5 text-xs font-medium">
                  Problem
                </span>
              )}
              {!cardProgress && mode === "srs" && (
                <span className="inline-flex items-center rounded-lg bg-stone-100 dark:bg-stone-800 text-stone-500 dark:text-stone-400 px-2 py-0.5 text-xs">
                  New
                </span>
              )}
            </div>

            <div className="flex items-center gap-1">
              {(revealed || direction === "it-en") && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    speakItalian(currentCard.word);
                  }}
                  aria-label="Listen to Italian pronunciation"
                  className="rounded-xl p-2 text-stone-500 hover:text-teal-700 dark:text-stone-400 dark:hover:text-teal-300 hover:bg-stone-100 dark:hover:bg-stone-800 transition"
                >
                  <Volume2 className="h-5 w-5" />
                </button>
              )}
              {revealed && currentCard.source === "wordbank" && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleExcludeCurrent();
                  }}
                  title="Skip this word from WordBank"
                  aria-label="Exclude word from WordBank"
                  className="rounded-xl p-2 text-stone-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-stone-100 dark:hover:bg-stone-800 transition"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>

          {/* Center prompt & answer */}
          <div className="my-auto py-6 text-center">
            <p className="text-xs uppercase tracking-wider text-stone-400 dark:text-stone-500 mb-2">
              {direction === "en-it" ? "English" : "Italian"}
            </p>
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-stone-900 dark:text-stone-50 leading-snug">
              {frontText}
            </h1>

            {revealed ? (
              <div className="mt-6 pt-6 border-t border-stone-100 dark:border-stone-800 space-y-4">
                <div>
                  <p className="text-xs uppercase tracking-wider text-teal-600 dark:text-teal-400 mb-1.5">
                    {direction === "en-it" ? "Italian" : "English"}
                  </p>
                  <div className="flex items-center justify-center gap-2 flex-wrap">
                    <span className="text-3xl sm:text-4xl font-bold tracking-tight text-teal-800 dark:text-teal-300">
                      {backMainText}
                    </span>
                    {currentCard.gender && (
                      <span className="rounded-lg bg-stone-100 dark:bg-stone-800 px-2 py-0.5 text-xs font-medium text-stone-600 dark:text-stone-300">
                        {currentCard.gender === "m" ? "masc." : "fem."}
                      </span>
                    )}
                  </div>
                </div>

                {currentCard.exampleIt && (
                  <div className="rounded-2xl bg-stone-50 dark:bg-stone-950/70 border border-stone-200/70 dark:border-stone-800 px-4 py-3 text-left">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-medium text-stone-800 dark:text-stone-100 leading-relaxed">
                        {currentCard.exampleIt}
                      </p>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          speakItalian(currentCard.exampleIt);
                        }}
                        aria-label="Play example sentence"
                        className="shrink-0 rounded-lg p-1 text-stone-400 hover:text-teal-700 dark:hover:text-teal-300"
                      >
                        <Volume2 className="h-4 w-4" />
                      </button>
                    </div>
                    {currentCard.exampleEn && (
                      <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">
                        {currentCard.exampleEn}
                      </p>
                    )}
                  </div>
                )}

                {currentCard.notes && (
                  <p className="text-xs text-stone-500 dark:text-stone-400 italic">
                    Note: {currentCard.notes}
                  </p>
                )}
              </div>
            ) : (
              <p className="mt-8 text-xs text-stone-400 dark:text-stone-500">
                Tap card or press Space to reveal
              </p>
            )}
          </div>

          <div className="h-1" />
        </div>
      )}

      {/* Undo exclude toast */}
      {undoKey && (
        <div className="flex items-center justify-between rounded-2xl bg-stone-900 dark:bg-stone-100 text-stone-50 dark:text-stone-900 px-4 py-2.5 text-xs">
          <span>Word hidden from WordBank.</span>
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

      {/* Thumb-friendly action bar */}
      <div className="pt-1">
        {!revealed ? (
          <button
            type="button"
            disabled={!currentCard}
            onClick={() => setRevealed(true)}
            className="w-full rounded-2xl bg-teal-700 hover:bg-teal-600 active:scale-[0.99] text-white font-semibold py-4 text-base shadow-xs transition inline-flex items-center justify-center gap-2 disabled:opacity-50"
          >
            <Eye className="h-5 w-5" />
            Show answer
          </button>
        ) : mode === "quick" ? (
          <button
            type="button"
            onClick={handleQuickNext}
            className="w-full rounded-2xl bg-teal-700 hover:bg-teal-600 active:scale-[0.99] text-white font-semibold py-4 text-base shadow-xs transition"
          >
            Next card
          </button>
        ) : (
          <div className="space-y-1.5">
            <p className="text-center text-[11px] text-stone-400 dark:text-stone-500">
              How well did you recall it?
            </p>
            <div className="grid grid-cols-5 gap-1.5 sm:gap-2">
              {([1, 2, 3, 4, 5] as Rating[]).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => handleRate(r)}
                  className={`flex flex-col items-center justify-center rounded-2xl border py-3 px-1 transition active:scale-[0.96] ${RATING_BUTTON_STYLES[r]}`}
                >
                  <span className="text-lg font-bold leading-none tabular-nums">
                    {r}
                  </span>
                  <span className="text-[10px] font-medium mt-1 leading-tight">
                    {RATING_META[r].shortLabel}
                  </span>
                  {intervalHints && (
                    <span className="text-[10px] opacity-65 mt-0.5 tabular-nums">
                      {intervalHints[r]}
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
