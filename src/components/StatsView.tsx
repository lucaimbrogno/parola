"use client";

import { Flame, RotateCcw, Sparkles } from "lucide-react";
import {
  CEFR_LEVELS,
  type UserPreferences,
  type VocabStats,
  type WordBankIndex,
} from "@/lib/types";

interface StatsViewProps {
  stats: VocabStats;
  wordBankIndex: WordBankIndex | null;
  preferences: UserPreferences;
  excludedKeys: string[];
  onRestoreExcluded: (cardKey: string) => void;
  onUpdatePreferences: (patch: Partial<UserPreferences>) => void;
}

export function StatsView({
  stats,
  wordBankIndex,
  preferences,
  excludedKeys,
  onRestoreExcluded,
  onUpdatePreferences,
}: StatsViewProps) {
  const maxDay = Math.max(
    1,
    ...stats.last7Days.map((d) => d.reviews),
  );

  return (
    <div className="space-y-6 pb-6">
      {/* Knowledge Score hero */}
      <section className="rounded-3xl bg-gradient-to-br from-teal-700 to-teal-900 text-white p-6 shadow-xs">
        <div className="flex items-center gap-2 text-teal-100 text-xs font-medium mb-2">
          <Sparkles className="h-4 w-4" />
          Knowledge score
        </div>
        <div className="flex items-baseline gap-2">
          <span className="text-4xl font-bold tracking-tight tabular-nums">
            {stats.knowledgeScore}
          </span>
          <span className="text-sm text-teal-100/90">words</span>
        </div>
        <p className="text-xs text-teal-100/80 mt-2 leading-relaxed">
          Estimated words you would still remember 14 days from now with no extra practice.
        </p>
      </section>

      {/* Quick stats grid */}
      <section className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="rounded-2xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 p-4">
          <div className="text-xs text-stone-500 dark:text-stone-400">Today</div>
          <div className="text-2xl font-bold mt-1 tabular-nums">
            {stats.todayReviews}
          </div>
          <div className="text-[11px] text-stone-400">reviews</div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 p-4">
          <div className="text-xs text-stone-500 dark:text-stone-400 flex items-center gap-1">
            <Flame className="h-3.5 w-3.5 text-amber-500" />
            Streak
          </div>
          <div className="text-2xl font-bold mt-1 tabular-nums">
            {stats.dailyStreak}
          </div>
          <div className="text-[11px] text-stone-400">
            {stats.dailyStreak === 1 ? "day" : "days"}
          </div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 p-4">
          <div className="text-xs text-stone-500 dark:text-stone-400">
            Mastered
          </div>
          <div className="text-2xl font-bold mt-1 text-emerald-700 dark:text-emerald-400 tabular-nums">
            {stats.masteredCount}
          </div>
          <div className="text-[11px] text-stone-400">solid recall</div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 p-4">
          <div className="text-xs text-stone-500 dark:text-stone-400">
            Learning
          </div>
          <div className="text-2xl font-bold mt-1 text-amber-600 dark:text-amber-400 tabular-nums">
            {stats.learningCount}
          </div>
          <div className="text-[11px] text-stone-400">in progress</div>
        </div>
      </section>

      {/* Last 7 days activity */}
      <section className="rounded-2xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 p-4">
        <h3 className="text-sm font-semibold mb-4">Last 7 days</h3>
        <div className="grid grid-cols-7 gap-2 items-end h-28">
          {stats.last7Days.map((day) => {
            const pct = Math.max(
              day.reviews > 0 ? 12 : 4,
              Math.round((day.reviews / maxDay) * 100),
            );
            const weekday = new Date(`${day.date}T12:00:00Z`).toLocaleDateString(
              "en-US",
              { weekday: "short", timeZone: "UTC" },
            );
            return (
              <div
                key={day.date}
                className="flex flex-col items-center justify-end h-full gap-1.5"
              >
                <span className="text-[10px] text-stone-400 tabular-nums">
                  {day.reviews > 0 ? day.reviews : ""}
                </span>
                <div className="w-full flex items-end justify-center flex-1">
                  <div
                    className={`w-full max-w-8 rounded-t-lg transition-all ${
                      day.reviews > 0
                        ? "bg-teal-600 dark:bg-teal-400"
                        : "bg-stone-100 dark:bg-stone-800"
                    }`}
                    style={{ height: `${pct}%` }}
                  />
                </div>
                <span className="text-[11px] text-stone-500 dark:text-stone-400">
                  {weekday.slice(0, 2)}
                </span>
              </div>
            );
          })}
        </div>
      </section>

      {/* Level progress breakdown */}
      <section className="rounded-2xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 p-4 space-y-3">
        <h3 className="text-sm font-semibold">Italian WordBank progress</h3>
        <div className="space-y-3">
          {CEFR_LEVELS.map((lvl) => {
            const total = wordBankIndex?.levels[lvl] ?? 0;
            const row = stats.levelMastery[lvl];
            const pct =
              total > 0 ? Math.min(100, Math.round((row.mastered / total) * 100)) : 0;
            return (
              <div key={lvl} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="font-semibold">{lvl}</span>
                  <span className="text-stone-500 dark:text-stone-400 tabular-nums">
                    {row.mastered} mastered · {row.practiced} seen /{" "}
                    {total.toLocaleString()}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-stone-100 dark:bg-stone-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-teal-600 dark:bg-teal-400"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Settings */}
      <section className="rounded-2xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 divide-y divide-stone-100 dark:divide-stone-800">
        <div className="p-4 flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold">Cards per round</h3>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              Ratings before showing a round summary
            </p>
          </div>
          <div className="inline-flex gap-1">
            {[10, 20, 30, 50].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => onUpdatePreferences({ sessionSize: n })}
                className={`px-2.5 py-1.5 rounded-xl text-xs font-medium tabular-nums transition ${
                  preferences.sessionSize === n
                    ? "bg-teal-700 text-white"
                    : "bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300"
                }`}
              >
                {n}
              </button>
            ))}
          </div>
        </div>

        <div className="p-4 flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold">Max review gap</h3>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              Cap how long mastered words can stay hidden
            </p>
          </div>
          <div className="inline-flex gap-1">
            {(
              [
                [60, "60d"],
                [90, "90d"],
                [180, "180d"],
                [0, "Off"],
              ] as const
            ).map(([days, label]) => (
              <button
                key={days}
                type="button"
                onClick={() => onUpdatePreferences({ maxIntervalDays: days })}
                className={`px-2.5 py-1.5 rounded-xl text-xs font-medium tabular-nums transition ${
                  preferences.maxIntervalDays === days
                    ? "bg-teal-700 text-white"
                    : "bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Excluded words */}
      {excludedKeys.length > 0 && (
        <section className="rounded-2xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 p-4 space-y-2.5">
          <h3 className="text-sm font-semibold">
            Skipped WordBank words ({excludedKeys.length})
          </h3>
          <div className="flex flex-wrap gap-2">
            {excludedKeys.map((key) => {
              const label = key.replace(/^wb:/, "");
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => onRestoreExcluded(key)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 dark:hover:bg-stone-700 px-3 py-1.5 text-xs font-medium transition"
                  title="Restore word to practice"
                >
                  <span>{label}</span>
                  <RotateCcw className="h-3 w-3 text-stone-500" />
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
