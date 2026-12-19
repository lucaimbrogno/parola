"use client";

import { useState } from "react";
import { AlertTriangle, ChevronRight, Plus } from "lucide-react";
import {
  CEFR_LEVELS,
  type CefrLevel,
  type CustomWordList,
  type VocabStats,
  type WordBankIndex,
} from "@/lib/types";

export type SelectedDeck =
  | { kind: "level"; level: CefrLevel }
  | { kind: "problem" }
  | { kind: "custom"; listId: string };

const LEVEL_NAMES: Record<CefrLevel, string> = {
  A1: "Beginner essentials",
  A2: "Everyday basics",
  B1: "Intermediate",
  B2: "Upper intermediate",
  C1: "Advanced",
  C2: "Rare & nuanced",
};

interface DecksHomeViewProps {
  wordBankIndex: WordBankIndex | null;
  lists: CustomWordList[];
  stats: VocabStats;
  customMasteredByListId: Record<string, { mastered: number; practiced: number }>;
  onSelectDeck: (deck: SelectedDeck) => void;
  onCreateList: (name: string) => Promise<CustomWordList | null>;
}

export function DecksHomeView({
  wordBankIndex,
  lists,
  stats,
  customMasteredByListId,
  onSelectDeck,
  onCreateList,
}: DecksHomeViewProps) {
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState("");
  const [creating, setCreating] = useState(false);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim()) return;
    setCreating(true);
    try {
      const created = await onCreateList(newName.trim());
      if (created) {
        setNewName("");
        setShowCreate(false);
        onSelectDeck({ kind: "custom", listId: created.id });
      }
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="space-y-6 pb-10">
      {/* Problem words row — only shown if you have words to fix */}
      {stats.problemCount > 0 && (
        <button
          type="button"
          onClick={() => onSelectDeck({ kind: "problem" })}
          className="w-full text-left rounded-2xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200/80 dark:border-rose-900/70 px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition"
        >
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-xl bg-rose-100 dark:bg-rose-950 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
              <AlertTriangle className="h-4.5 w-4.5" />
            </div>
            <div>
              <div className="text-sm font-semibold text-stone-900 dark:text-stone-50">
                Problem words
              </div>
              <div className="text-xs text-stone-500 dark:text-stone-400">
                {stats.problemCount}{" "}
                {stats.problemCount === 1 ? "word" : "words"} you missed recently
              </div>
            </div>
          </div>
          <ChevronRight className="h-4 w-4 text-stone-400 shrink-0" />
        </button>
      )}

      {/* Italian WordBank Decks */}
      <section className="space-y-2.5">
        <div className="flex items-baseline justify-between px-1">
          <h2 className="text-sm font-semibold text-stone-700 dark:text-stone-300">
            Italian WordBank
          </h2>
          {wordBankIndex && (
            <span className="text-xs text-stone-400 tabular-nums">
              {wordBankIndex.totalWords.toLocaleString()} words
            </span>
          )}
        </div>

        <div className="rounded-2xl bg-white dark:bg-stone-900 border border-stone-200/90 dark:border-stone-800 divide-y divide-stone-100 dark:divide-stone-800 overflow-hidden shadow-2xs">
          {CEFR_LEVELS.map((lvl) => {
            const total = wordBankIndex?.levels[lvl] ?? 0;
            const row = stats.levelMastery[lvl];
            const pct =
              total > 0 ? Math.min(100, Math.round((row.mastered / total) * 100)) : 0;

            return (
              <button
                key={lvl}
                type="button"
                onClick={() => onSelectDeck({ kind: "level", level: lvl })}
                className="w-full text-left px-4 py-3.5 flex items-center justify-between gap-4 hover:bg-stone-50 dark:hover:bg-stone-800/50 active:bg-stone-100 dark:active:bg-stone-800 transition"
              >
                <div className="flex items-center gap-3.5 min-w-0 flex-1">
                  <span className="h-10 w-10 rounded-xl bg-teal-50 dark:bg-teal-950/70 text-teal-800 dark:text-teal-300 font-bold text-sm flex items-center justify-center shrink-0">
                    {lvl}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-sm font-medium text-stone-900 dark:text-stone-50 truncate">
                        {LEVEL_NAMES[lvl]}
                      </span>
                      <span className="text-xs text-stone-400 dark:text-stone-500 tabular-nums shrink-0">
                        {row.mastered} / {total.toLocaleString()}
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 w-full rounded-full bg-stone-100 dark:bg-stone-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-teal-600 dark:bg-teal-400 transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 text-stone-300 dark:text-stone-600 shrink-0" />
              </button>
            );
          })}
        </div>
      </section>

      {/* Your Custom Word Lists */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-sm font-semibold text-stone-700 dark:text-stone-300">
            Your word lists
          </h2>
          <button
            type="button"
            onClick={() => setShowCreate((v) => !v)}
            className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline"
          >
            <Plus className="h-3.5 w-3.5" />
            New list
          </button>
        </div>

        {showCreate && (
          <form onSubmit={handleCreate} className="flex gap-2">
            <input
              autoFocus
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="List name (e.g. Travel Italian)"
              className="flex-1 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 px-3.5 py-2.5 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
            <button
              type="submit"
              disabled={creating || !newName.trim()}
              className="rounded-xl bg-teal-700 hover:bg-teal-600 text-white px-4 py-2.5 text-sm font-medium disabled:opacity-50"
            >
              Create
            </button>
          </form>
        )}

        {lists.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-stone-300 dark:border-stone-800 p-5 text-center text-xs text-stone-500 dark:text-stone-400">
            No custom lists yet. Tap <strong>New list</strong> to create one.
          </div>
        ) : (
          <div className="rounded-2xl bg-white dark:bg-stone-900 border border-stone-200/90 dark:border-stone-800 divide-y divide-stone-100 dark:divide-stone-800 overflow-hidden shadow-2xs">
            {lists.map((list) => {
              const total = list.words.length;
              const stat = customMasteredByListId[list.id] ?? {
                mastered: 0,
                practiced: 0,
              };
              const pct =
                total > 0 ? Math.min(100, Math.round((stat.mastered / total) * 100)) : 0;

              return (
                <button
                  key={list.id}
                  type="button"
                  onClick={() =>
                    onSelectDeck({ kind: "custom", listId: list.id })
                  }
                  className="w-full text-left px-4 py-3.5 flex items-center justify-between gap-4 hover:bg-stone-50 dark:hover:bg-stone-800/50 transition"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-sm font-medium text-stone-900 dark:text-stone-50 truncate">
                        {list.name}
                      </span>
                      <span className="text-xs text-stone-400 dark:text-stone-500 tabular-nums shrink-0">
                        {stat.mastered} / {total}
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 w-full rounded-full bg-stone-100 dark:bg-stone-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-teal-600 dark:bg-teal-400 transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                  <ChevronRight className="h-4 w-4 text-stone-300 dark:text-stone-600 shrink-0" />
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
