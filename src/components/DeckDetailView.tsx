"use client";

import { useMemo, useState } from "react";
import {
  ArrowLeft,
  Play,
  Plus,
  RotateCcw,
  Search,
  Shuffle,
  Trash2,
  Upload,
  Volume2,
} from "lucide-react";
import { isMastered, isProblemWord } from "@/lib/srs";
import type { CardProgress, StudyCard } from "@/lib/types";
import { formatItalianWithArticle, speakItalian } from "@/lib/wordbank-client";

type StatusFilter = "all" | "due" | "learning" | "mastered" | "problem" | "unseen";

interface DeckDetailViewProps {
  title: string;
  subtitle: string;
  cards: StudyCard[];
  loading: boolean;
  isCustomList: boolean;
  progressMap: Record<string, CardProgress>;
  onBack: () => void;
  onStartPractice: (mode: "srs" | "quick" | "refresher") => void;
  onAddWord?: (payload: {
    word: string;
    translation: string;
    pos: string;
    gender: "m" | "f" | null;
    exampleIt: string;
    exampleEn: string;
  }) => Promise<void>;
  onBulkImport?: (
    items: Array<{ word: string; translation: string }>,
  ) => Promise<number>;
  onDeleteWord?: (wordId: string) => Promise<void>;
  onDeleteList?: () => Promise<void>;
}

export function DeckDetailView({
  title,
  subtitle,
  cards,
  loading,
  isCustomList,
  progressMap,
  onBack,
  onStartPractice,
  onAddWord,
  onBulkImport,
  onDeleteWord,
  onDeleteList,
}: DeckDetailViewProps) {
  const [filter, setFilter] = useState<StatusFilter>("all");
  const [query, setQuery] = useState("");
  const [visibleCount, setVisibleCount] = useState(50);

  // Custom list inline forms
  const [showAddForm, setShowAddForm] = useState(false);
  const [showImportForm, setShowImportForm] = useState(false);
  const [wItalian, setWItalian] = useState("");
  const [wEnglish, setWEnglish] = useState("");
  const [wPos, setWPos] = useState("noun");
  const [wGender, setWGender] = useState<"" | "m" | "f">("");
  const [wExIt, setWExIt] = useState("");
  const [wExEn, setWExEn] = useState("");
  const [importText, setImportText] = useState("");
  const [importMsg, setImportMsg] = useState<string | null>(null);

  const summary = useMemo(() => {
    const nowMs = Date.now();
    let mastered = 0;
    let learning = 0;
    let problem = 0;
    let due = 0;
    let unseen = 0;

    for (const c of cards) {
      const p = progressMap[c.cardKey];
      if (!p) {
        unseen += 1;
        continue;
      }
      if (isMastered(p)) mastered += 1;
      else learning += 1;
      if (isProblemWord(p)) problem += 1;
      if (new Date(p.dueAt).getTime() <= nowMs) due += 1;
    }

    const total = cards.length;
    const pct = total > 0 ? Math.round((mastered / total) * 100) : 0;
    return { total, mastered, learning, problem, due, unseen, pct };
  }, [cards, progressMap]);

  const filteredCards = useMemo(() => {
    const q = query.trim().toLowerCase();
    const nowMs = Date.now();
    return cards.filter((c) => {
      const p = progressMap[c.cardKey];
      if (filter === "mastered" && (!p || !isMastered(p))) return false;
      if (filter === "learning" && (!p || isMastered(p))) return false;
      if (filter === "problem" && (!p || !isProblemWord(p))) return false;
      if (filter === "due" && (!p || new Date(p.dueAt).getTime() > nowMs)) {
        return false;
      }
      if (filter === "unseen" && p) return false;
      if (q) {
        return (
          c.word.toLowerCase().includes(q) ||
          c.translation.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [cards, progressMap, filter, query]);

  async function handleAddSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!onAddWord || !wItalian.trim() || !wEnglish.trim()) return;
    await onAddWord({
      word: wItalian.trim(),
      translation: wEnglish.trim(),
      pos: wPos,
      gender: wPos === "noun" && wGender ? wGender : null,
      exampleIt: wExIt.trim(),
      exampleEn: wExEn.trim(),
    });
    setWItalian("");
    setWEnglish("");
    setWGender("");
    setWExIt("");
    setWExEn("");
    setShowAddForm(false);
  }

  async function handleImportSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!onBulkImport || !importText.trim()) return;
    const lines = importText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const items: Array<{ word: string; translation: string }> = [];
    for (const line of lines) {
      let parts: string[] = [];
      if (line.includes("\t")) parts = line.split("\t");
      else if (line.includes(" - ")) parts = line.split(" - ");
      else if (line.includes(",")) {
        const i = line.indexOf(",");
        parts = [line.slice(0, i), line.slice(i + 1)];
      }
      if (parts.length >= 2) {
        const word = parts[0].replace(/^"|"$/g, "").trim();
        const translation = parts.slice(1).join(", ").replace(/^"|"$/g, "").trim();
        if (word && translation) items.push({ word, translation });
      }
    }
    if (items.length === 0) {
      setImportMsg("Format one pair per line: italian, english");
      return;
    }
    const count = await onBulkImport(items);
    setImportMsg(`Added ${count} words.`);
    setImportText("");
  }

  const shownCards = filteredCards.slice(0, visibleCount);

  return (
    <div className="space-y-5 pb-10">
      {/* Back + Title */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-50"
        >
          <ArrowLeft className="h-4 w-4" />
          All word lists
        </button>

        {isCustomList && onDeleteList && (
          <button
            type="button"
            onClick={onDeleteList}
            className="text-xs text-stone-400 hover:text-rose-600 inline-flex items-center gap-1"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Delete list
          </button>
        )}
      </div>

      {/* Deck Summary Card */}
      <section className="rounded-2xl bg-white dark:bg-stone-900 border border-stone-200/90 dark:border-stone-800 p-5 space-y-4 shadow-2xs">
        <div className="flex items-baseline justify-between gap-2">
          <div>
            <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
            <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
              {subtitle}
            </p>
          </div>
          <span className="text-sm font-semibold text-teal-700 dark:text-teal-400 tabular-nums">
            {summary.pct}%
          </span>
        </div>

        {/* Progress bar */}
        <div className="space-y-2">
          <div className="h-2 w-full rounded-full bg-stone-100 dark:bg-stone-800 overflow-hidden flex">
            <div
              className="h-full bg-teal-600 dark:bg-teal-400 transition-all"
              style={{
                width: `${
                  summary.total > 0 ? (summary.mastered / summary.total) * 100 : 0
                }%`,
              }}
            />
            <div
              className="h-full bg-amber-400 dark:bg-amber-500 transition-all"
              style={{
                width: `${
                  summary.total > 0 ? (summary.learning / summary.total) * 100 : 0
                }%`,
              }}
            />
          </div>

          <div className="grid grid-cols-3 gap-2 text-center pt-1">
            <div className="rounded-xl bg-stone-50 dark:bg-stone-950/70 py-2">
              <div className="text-base font-semibold text-teal-700 dark:text-teal-400 tabular-nums">
                {summary.mastered}
              </div>
              <div className="text-[11px] text-stone-500 dark:text-stone-400">
                Mastered
              </div>
            </div>
            <div className="rounded-xl bg-stone-50 dark:bg-stone-950/70 py-2">
              <div className="text-base font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
                {summary.learning}
              </div>
              <div className="text-[11px] text-stone-500 dark:text-stone-400">
                Learning
              </div>
            </div>
            <div className="rounded-xl bg-stone-50 dark:bg-stone-950/70 py-2">
              <div className="text-base font-semibold text-stone-700 dark:text-stone-300 tabular-nums">
                {summary.unseen}
              </div>
              <div className="text-[11px] text-stone-500 dark:text-stone-400">
                Unseen
              </div>
            </div>
          </div>
        </div>

        {/* Practice actions */}
        <div className="grid grid-cols-2 gap-2 pt-1">
          <button
            type="button"
            disabled={cards.length === 0}
            onClick={() => onStartPractice("srs")}
            className="rounded-xl bg-teal-700 hover:bg-teal-600 active:scale-[0.98] text-white font-medium py-3 text-sm inline-flex items-center justify-center gap-2 transition disabled:opacity-40"
          >
            <Play className="h-4 w-4" />
            Practice{summary.due > 0 ? ` (${summary.due})` : ""}
          </button>
          <button
            type="button"
            disabled={cards.length === 0}
            onClick={() => onStartPractice("quick")}
            className="rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800/70 hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-800 dark:text-stone-100 font-medium py-3 text-sm inline-flex items-center justify-center gap-2 transition disabled:opacity-40"
          >
            <Shuffle className="h-4 w-4" />
            Quick review
          </button>
        </div>

        {/* Quiet secondary links: Refresher (only when mastered words exist) + custom list actions */}
        {(summary.mastered > 0 || isCustomList) && (
          <div className="flex items-center flex-wrap gap-x-2.5 gap-y-1 pt-1 border-t border-stone-100 dark:border-stone-800">
            {summary.mastered > 0 && (
              <button
                type="button"
                onClick={() => onStartPractice("refresher")}
                className="text-xs font-medium text-stone-500 hover:text-teal-700 dark:text-stone-400 dark:hover:text-teal-300 inline-flex items-center gap-1 py-1 transition"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Refresh mastered ({summary.mastered})
              </button>
            )}
            {summary.mastered > 0 && isCustomList && (
              <span className="text-stone-300 dark:text-stone-700">·</span>
            )}
            {isCustomList && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setShowAddForm((v) => !v);
                    setShowImportForm(false);
                  }}
                  className="text-xs font-medium text-teal-700 dark:text-teal-400 inline-flex items-center gap-1 py-1"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add word
                </button>
                <span className="text-stone-300 dark:text-stone-700">·</span>
                <button
                  type="button"
                  onClick={() => {
                    setShowImportForm((v) => !v);
                    setShowAddForm(false);
                    setImportMsg(null);
                  }}
                  className="text-xs font-medium text-stone-600 dark:text-stone-300 inline-flex items-center gap-1 py-1"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Bulk import
                </button>
              </>
            )}
          </div>
        )}
      </section>

      {/* Add single word form */}
      {isCustomList && showAddForm && (
        <form
          onSubmit={handleAddSubmit}
          className="rounded-2xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 p-4 space-y-2.5"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              required
              value={wItalian}
              onChange={(e) => setWItalian(e.target.value)}
              placeholder="Italian word (e.g. colazione)"
              className="rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-base sm:text-sm"
            />
            <input
              required
              value={wEnglish}
              onChange={(e) => setWEnglish(e.target.value)}
              placeholder="English meaning (e.g. breakfast)"
              className="rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-base sm:text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <select
              value={wPos}
              onChange={(e) => setWPos(e.target.value)}
              className="rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm"
            >
              <option value="noun">Noun</option>
              <option value="verb">Verb</option>
              <option value="adjective">Adjective</option>
              <option value="adverb">Adverb</option>
              <option value="other">Other</option>
            </select>
            {wPos === "noun" && (
              <select
                value={wGender}
                onChange={(e) => setWGender(e.target.value as "" | "m" | "f")}
                className="rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm"
              >
                <option value="">No gender</option>
                <option value="m">Masculine (m)</option>
                <option value="f">Feminine (f)</option>
              </select>
            )}
          </div>
          <input
            value={wExIt}
            onChange={(e) => setWExIt(e.target.value)}
            placeholder="Optional Italian example sentence"
            className="w-full rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-base sm:text-sm"
          />
          {wExIt && (
            <input
              value={wExEn}
              onChange={(e) => setWExEn(e.target.value)}
              placeholder="English translation"
              className="w-full rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-base sm:text-sm"
            />
          )}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="px-3 py-1.5 text-xs text-stone-500"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-xl bg-teal-700 text-white px-4 py-1.5 text-xs font-medium"
            >
              Save word
            </button>
          </div>
        </form>
      )}

      {/* Bulk import form */}
      {isCustomList && showImportForm && (
        <form
          onSubmit={handleImportSubmit}
          className="rounded-2xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 p-4 space-y-2.5"
        >
          <p className="text-xs text-stone-500 dark:text-stone-400">
            Paste one word pair per line (`italian, english` or tab-separated)
          </p>
          <textarea
            rows={4}
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
            placeholder={"caffè, coffee\nconto, bill\nscusi, excuse me"}
            className="w-full rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm font-mono"
          />
          {importMsg && (
            <p className="text-xs text-teal-700 dark:text-teal-300">{importMsg}</p>
          )}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowImportForm(false)}
              className="px-3 py-1.5 text-xs text-stone-500"
            >
              Close
            </button>
            <button
              type="submit"
              className="rounded-xl bg-teal-700 text-white px-4 py-1.5 text-xs font-medium"
            >
              Import
            </button>
          </div>
        </form>
      )}

      {/* Summary Word List */}
      <section className="space-y-3">
        {/* Filter pills + search */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {(
            [
              ["all", `All (${summary.total})`],
              ["learning", `Learning (${summary.learning})`],
              ["mastered", `Mastered (${summary.mastered})`],
              ...(summary.problem > 0
                ? ([["problem", `Problem (${summary.problem})`]] as const)
                : []),
              ["unseen", `Unseen (${summary.unseen})`],
            ] as Array<[StatusFilter, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setFilter(id);
                setVisibleCount(50);
              }}
              className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-medium transition ${
                filter === id
                  ? "bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900"
                  : "bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 text-stone-600 dark:text-stone-300"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="relative">
          <Search className="h-4 w-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setVisibleCount(50);
            }}
            placeholder="Filter words in this deck..."
            className="w-full rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 pl-9 pr-3 py-2 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
          />
        </div>

        {loading ? (
          <div className="h-40 rounded-2xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 animate-pulse" />
        ) : shownCards.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-stone-300 dark:border-stone-800 p-6 text-center text-xs text-stone-500">
            No matching words.
          </div>
        ) : (
          <div className="rounded-2xl bg-white dark:bg-stone-900 border border-stone-200/90 dark:border-stone-800 divide-y divide-stone-100 dark:divide-stone-800">
            {shownCards.map((card) => {
              const p = progressMap[card.cardKey];
              const mastered = p ? isMastered(p) : false;
              const problem = p ? isProblemWord(p) : false;
              const italian = formatItalianWithArticle(card.word, card.article);

              return (
                <div
                  key={card.cardKey}
                  className="px-4 py-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-baseline gap-1.5 flex-wrap">
                      <span className="font-medium text-sm text-stone-900 dark:text-stone-50">
                        {italian}
                      </span>
                      {card.gender && (
                        <span className="text-xs italic text-stone-400">
                          {card.gender}
                        </span>
                      )}
                      <span className="text-xs text-stone-400 dark:text-stone-500">
                        {card.pos !== "other" ? card.pos : ""}
                      </span>
                    </div>
                    <p className="text-xs text-stone-500 dark:text-stone-400 truncate mt-0.5">
                      {card.translation}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {p && (
                      <span
                        className={`rounded-lg px-2 py-0.5 text-[11px] font-medium tabular-nums ${
                          problem
                            ? "bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300"
                            : mastered
                              ? "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300"
                              : "bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300"
                        }`}
                      >
                        {problem
                          ? `Problem · ${p.lastRating}`
                          : mastered
                            ? `Mastered`
                            : `Rating ${p.lastRating}`}
                      </span>
                    )}

                    <button
                      type="button"
                      onClick={() => speakItalian(card.word)}
                      aria-label={`Listen to ${card.word}`}
                      className="p-1 text-stone-400 hover:text-teal-700 dark:hover:text-teal-300"
                    >
                      <Volume2 className="h-4 w-4" />
                    </button>

                    {isCustomList && onDeleteWord && (
                      <button
                        type="button"
                        onClick={() =>
                          onDeleteWord(card.cardKey.replace(/^cw:/, ""))
                        }
                        aria-label="Delete word"
                        className="p-1 text-stone-400 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {filteredCards.length > visibleCount && (
          <button
            type="button"
            onClick={() => setVisibleCount((n) => n + 50)}
            className="w-full rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 py-2.5 text-xs font-medium text-stone-600 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800"
          >
            Show more ({filteredCards.length - visibleCount} remaining)
          </button>
        )}
      </section>
    </div>
  );
}
