"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Play,
  Plus,
  Search,
  Trash2,
  Upload,
  Volume2,
} from "lucide-react";
import {
  CEFR_LEVELS,
  type CefrLevel,
  type CustomWordList,
  type StudyCard,
  type UserPreferences,
  type VocabStats,
  type WordBankEntry,
  type WordBankIndex,
} from "@/lib/types";
import {
  formatItalianWithArticle,
  loadWordBankLevels,
  speakItalian,
} from "@/lib/wordbank-client";

const LEVEL_DESCRIPTIONS: Record<CefrLevel, string> = {
  A1: "Core essentials",
  A2: "Everyday basics",
  B1: "Intermediate",
  B2: "Upper intermediate",
  C1: "Advanced",
  C2: "Rare & nuanced",
};

interface ListsViewProps {
  wordBankIndex: WordBankIndex | null;
  preferences: UserPreferences;
  lists: CustomWordList[];
  stats: VocabStats;
  problemCards: StudyCard[];
  onToggleLevel: (level: CefrLevel) => void;
  onCreateList: (name: string) => Promise<CustomWordList | null>;
  onToggleListActive: (listId: string, isActive: boolean) => Promise<void>;
  onDeleteList: (listId: string) => Promise<void>;
  onAddWord: (
    listId: string,
    payload: {
      word: string;
      translation: string;
      pos: string;
      gender: "m" | "f" | null;
      exampleIt: string;
      exampleEn: string;
    },
  ) => Promise<void>;
  onBulkImport: (
    listId: string,
    items: Array<{ word: string; translation: string }>,
  ) => Promise<number>;
  onDeleteWord: (wordId: string) => Promise<void>;
  onStartQuickReview: (
    scope:
      | { kind: "problem" }
      | { kind: "list"; listId: string; listName: string },
  ) => void;
}

export function ListsView({
  wordBankIndex,
  preferences,
  lists,
  stats,
  problemCards,
  onToggleLevel,
  onCreateList,
  onToggleListActive,
  onDeleteList,
  onAddWord,
  onBulkImport,
  onDeleteWord,
  onStartQuickReview,
}: ListsViewProps) {
  const [newListName, setNewListName] = useState("");
  const [creatingList, setCreatingList] = useState(false);
  const [expandedListId, setExpandedListId] = useState<string | null>(null);
  const [showProblems, setShowProblems] = useState(false);

  // Add single word form state
  const [addWordListId, setAddWordListId] = useState<string | null>(null);
  const [wItalian, setWItalian] = useState("");
  const [wEnglish, setWEnglish] = useState("");
  const [wPos, setWPos] = useState("noun");
  const [wGender, setWGender] = useState<"" | "m" | "f">("");
  const [wExIt, setWExIt] = useState("");
  const [wExEn, setWExEn] = useState("");

  // Bulk import state
  const [importListId, setImportListId] = useState<string | null>(null);
  const [importText, setImportText] = useState("");
  const [importStatus, setImportStatus] = useState<string | null>(null);

  // Dictionary search state
  const [searchQuery, setSearchQuery] = useState("");
  const [allDictionary, setAllDictionary] = useState<WordBankEntry[] | null>(
    null,
  );
  const [loadingDict, setLoadingDict] = useState(false);
  const [addedFeedback, setAddedFeedback] = useState<string | null>(null);

  async function ensureDictionaryLoaded() {
    if (allDictionary || loadingDict) return;
    setLoadingDict(true);
    try {
      const entries = await loadWordBankLevels(CEFR_LEVELS);
      setAllDictionary(entries);
    } finally {
      setLoadingDict(false);
    }
  }

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q || !allDictionary) return [];
    const exact: WordBankEntry[] = [];
    const partial: WordBankEntry[] = [];
    for (const entry of allDictionary) {
      const w = entry.word.toLowerCase();
      const t = entry.translation.toLowerCase();
      if (w === q || t === q) {
        exact.push(entry);
      } else if (w.startsWith(q) || t.includes(q) || w.includes(q)) {
        partial.push(entry);
      }
      if (exact.length + partial.length >= 25) break;
    }
    return [...exact, ...partial].slice(0, 20);
  }, [searchQuery, allDictionary]);

  async function handleCreateList(e: React.FormEvent) {
    e.preventDefault();
    if (!newListName.trim()) return;
    setCreatingList(true);
    try {
      const created = await onCreateList(newListName.trim());
      if (created) {
        setNewListName("");
        setExpandedListId(created.id);
      }
    } finally {
      setCreatingList(false);
    }
  }

  async function handleAddSingleWord(e: React.FormEvent) {
    e.preventDefault();
    if (!addWordListId || !wItalian.trim() || !wEnglish.trim()) return;
    await onAddWord(addWordListId, {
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
    setAddWordListId(null);
  }

  async function handleRunImport(e: React.FormEvent) {
    e.preventDefault();
    if (!importListId || !importText.trim()) return;
    const lines = importText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const parsed: Array<{ word: string; translation: string }> = [];
    for (const line of lines) {
      let parts: string[] = [];
      if (line.includes("\t")) parts = line.split("\t");
      else if (line.includes(" - ")) parts = line.split(" - ");
      else if (line.includes(",")) {
        const idx = line.indexOf(",");
        parts = [line.slice(0, idx), line.slice(idx + 1)];
      } else if (line.includes(";")) {
        const idx = line.indexOf(";");
        parts = [line.slice(0, idx), line.slice(idx + 1)];
      }
      if (parts.length >= 2) {
        const word = parts[0].replace(/^"|"$/g, "").trim();
        const translation = parts.slice(1).join(", ").replace(/^"|"$/g, "").trim();
        if (word && translation) parsed.push({ word, translation });
      }
    }
    if (parsed.length === 0) {
      setImportStatus("Use one pair per line: italian, english (or tab / dash).");
      return;
    }
    const count = await onBulkImport(importListId, parsed);
    setImportStatus(`Imported ${count} words.`);
    setImportText("");
  }

  async function handleQuickAddFromDictionary(entry: WordBankEntry) {
    let targetList = lists[0];
    if (!targetList) {
      const created = await onCreateList("Saved words");
      if (!created) return;
      targetList = created;
    }
    await onAddWord(targetList.id, {
      word: entry.word,
      translation: entry.translation,
      pos: entry.pos,
      gender: entry.gender ?? null,
      exampleIt: entry.exampleIt,
      exampleEn: entry.exampleEn,
    });
    setAddedFeedback(`${entry.word} → ${targetList.name}`);
    window.setTimeout(() => setAddedFeedback(null), 2500);
  }

  return (
    <div className="space-y-7 pb-6">
      {/* Italian WordBank CEFR levels */}
      <section>
        <div className="flex items-baseline justify-between mb-3">
          <div>
            <h2 className="text-base font-semibold tracking-tight">
              Italian WordBank
            </h2>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              Tap levels to include them in your daily flashcards
            </p>
          </div>
          {wordBankIndex && (
            <span className="text-xs text-stone-400 dark:text-stone-500 tabular-nums">
              {wordBankIndex.totalWords.toLocaleString()} words
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          {CEFR_LEVELS.map((lvl) => {
            const active = preferences.selectedLevels.includes(lvl);
            const total = wordBankIndex?.levels[lvl] ?? 0;
            const mastery = stats.levelMastery[lvl];
            const pct =
              total > 0 ? Math.min(100, Math.round((mastery.mastered / total) * 100)) : 0;

            return (
              <button
                key={lvl}
                type="button"
                onClick={() => onToggleLevel(lvl)}
                className={`text-left rounded-2xl border p-3.5 transition active:scale-[0.98] ${
                  active
                    ? "bg-teal-50/70 dark:bg-teal-950/40 border-teal-500/70 dark:border-teal-600 shadow-2xs"
                    : "bg-white dark:bg-stone-900 border-stone-200 dark:border-stone-800 hover:border-stone-300 dark:hover:border-stone-700"
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="text-base font-bold tracking-tight">
                    {lvl}
                  </span>
                  <span
                    className={`h-5 w-5 rounded-full flex items-center justify-center text-xs ${
                      active
                        ? "bg-teal-700 text-white"
                        : "border border-stone-300 dark:border-stone-700"
                    }`}
                  >
                    {active && <Check className="h-3 w-3" />}
                  </span>
                </div>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  {LEVEL_DESCRIPTIONS[lvl]}
                </p>
                <div className="mt-3">
                  <div className="flex justify-between text-[11px] text-stone-500 dark:text-stone-400 mb-1 tabular-nums">
                    <span>{mastery.mastered} mastered</span>
                    <span>{total.toLocaleString()}</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-stone-200/80 dark:bg-stone-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-teal-600 dark:bg-teal-400"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Problem Words */}
      <section className="rounded-2xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 p-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-9 w-9 shrink-0 rounded-xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center">
              <AlertTriangle className="h-4.5 w-4.5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-semibold">
                Problem words ({problemCards.length})
              </h3>
              <p className="text-xs text-stone-500 dark:text-stone-400 truncate">
                Words you rated 1 or 2 recently
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {problemCards.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => onStartQuickReview({ kind: "problem" })}
                  className="inline-flex items-center gap-1 rounded-xl bg-rose-600 hover:bg-rose-500 text-white px-3 py-1.5 text-xs font-medium transition"
                >
                  <Play className="h-3 w-3" />
                  Quick review
                </button>
                <button
                  type="button"
                  onClick={() => setShowProblems((v) => !v)}
                  className="rounded-xl p-1.5 text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800"
                >
                  {showProblems ? (
                    <ChevronUp className="h-4 w-4" />
                  ) : (
                    <ChevronDown className="h-4 w-4" />
                  )}
                </button>
              </>
            )}
          </div>
        </div>

        {showProblems && problemCards.length > 0 && (
          <ul className="mt-3 pt-3 border-t border-stone-100 dark:border-stone-800 divide-y divide-stone-100 dark:divide-stone-800 max-h-60 overflow-y-auto">
            {problemCards.map((c) => (
              <li
                key={c.cardKey}
                className="py-2 flex items-center justify-between gap-2 text-sm"
              >
                <div className="min-w-0">
                  <span className="font-medium">
                    {formatItalianWithArticle(c.word, c.article)}
                  </span>
                  <span className="text-stone-400 mx-1.5">—</span>
                  <span className="text-stone-600 dark:text-stone-300">
                    {c.translation}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => speakItalian(c.word)}
                  className="p-1 text-stone-400 hover:text-teal-600"
                >
                  <Volume2 className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Custom Word Lists */}
      <section className="space-y-3">
        <div>
          <h2 className="text-base font-semibold tracking-tight">
            Your word lists
          </h2>
          <p className="text-xs text-stone-500 dark:text-stone-400">
            Add your own words or paste a list to mix into practice
          </p>
        </div>

        <form onSubmit={handleCreateList} className="flex gap-2">
          <input
            type="text"
            value={newListName}
            onChange={(e) => setNewListName(e.target.value)}
            placeholder="New list name (e.g. Restaurant Italian)"
            className="flex-1 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 px-3.5 py-2.5 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
          />
          <button
            type="submit"
            disabled={creatingList || !newListName.trim()}
            className="rounded-xl bg-teal-700 hover:bg-teal-600 text-white px-4 py-2.5 text-sm font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            Create
          </button>
        </form>

        {lists.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-stone-300 dark:border-stone-800 p-5 text-center text-xs text-stone-500 dark:text-stone-400">
            No custom lists yet. Create one above or add words from dictionary search below.
          </div>
        ) : (
          <div className="space-y-2.5">
            {lists.map((list) => {
              const expanded = expandedListId === list.id;
              return (
                <div
                  key={list.id}
                  className="rounded-2xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 overflow-hidden"
                >
                  <div className="p-3.5 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-3 min-w-0">
                      <button
                        type="button"
                        onClick={() =>
                          onToggleListActive(list.id, !list.isActive)
                        }
                        aria-label={
                          list.isActive
                            ? "Disable list in practice"
                            : "Enable list in practice"
                        }
                        className={`h-5 w-5 shrink-0 rounded-md flex items-center justify-center transition ${
                          list.isActive
                            ? "bg-teal-700 text-white"
                            : "border border-stone-300 dark:border-stone-700"
                        }`}
                      >
                        {list.isActive && <Check className="h-3.5 w-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedListId(expanded ? null : list.id)
                        }
                        className="text-left min-w-0"
                      >
                        <div className="text-sm font-semibold truncate">
                          {list.name}
                        </div>
                        <div className="text-xs text-stone-500 dark:text-stone-400">
                          {list.words.length}{" "}
                          {list.words.length === 1 ? "word" : "words"}
                        </div>
                      </button>
                    </div>

                    <div className="flex items-center gap-1">
                      {list.words.length > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            onStartQuickReview({
                              kind: "list",
                              listId: list.id,
                              listName: list.name,
                            })
                          }
                          title="Quick review this list"
                          className="rounded-lg p-1.5 text-teal-700 dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/50"
                        >
                          <Play className="h-4 w-4" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setExpandedListId(list.id);
                          setAddWordListId(
                            addWordListId === list.id ? null : list.id,
                          );
                          setImportListId(null);
                        }}
                        title="Add word"
                        className="rounded-lg p-1.5 text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800"
                      >
                        <Plus className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setExpandedListId(list.id);
                          setImportListId(
                            importListId === list.id ? null : list.id,
                          );
                          setImportStatus(null);
                          setAddWordListId(null);
                        }}
                        title="Bulk import"
                        className="rounded-lg p-1.5 text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800"
                      >
                        <Upload className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteList(list.id)}
                        title="Delete list"
                        className="rounded-lg p-1.5 text-stone-400 hover:text-rose-600 hover:bg-stone-100 dark:hover:bg-stone-800"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {/* Add single word inline form */}
                  {addWordListId === list.id && (
                    <form
                      onSubmit={handleAddSingleWord}
                      className="p-3.5 pt-0 space-y-2 border-t border-stone-100 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-950/40"
                    >
                      <p className="text-xs font-medium pt-3">Add word</p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input
                          required
                          value={wItalian}
                          onChange={(e) => setWItalian(e.target.value)}
                          placeholder="Italian word (e.g. colazione)"
                          className="rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-base sm:text-sm"
                        />
                        <input
                          required
                          value={wEnglish}
                          onChange={(e) => setWEnglish(e.target.value)}
                          placeholder="English meaning (e.g. breakfast)"
                          className="rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-base sm:text-sm"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <select
                          value={wPos}
                          onChange={(e) => setWPos(e.target.value)}
                          className="rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-sm"
                        >
                          <option value="noun">Noun</option>
                          <option value="verb">Verb</option>
                          <option value="adjective">Adjective</option>
                          <option value="adverb">Adverb</option>
                          <option value="other">Phrase / Other</option>
                        </select>
                        {wPos === "noun" && (
                          <select
                            value={wGender}
                            onChange={(e) =>
                              setWGender(e.target.value as "" | "m" | "f")
                            }
                            className="rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-sm"
                          >
                            <option value="">No gender</option>
                            <option value="m">Masculine (il/lo)</option>
                            <option value="f">Feminine (la)</option>
                          </select>
                        )}
                      </div>
                      <input
                        value={wExIt}
                        onChange={(e) => setWExIt(e.target.value)}
                        placeholder="Optional Italian example sentence"
                        className="w-full rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-base sm:text-sm"
                      />
                      {wExIt && (
                        <input
                          value={wExEn}
                          onChange={(e) => setWExEn(e.target.value)}
                          placeholder="English translation of example"
                          className="w-full rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-base sm:text-sm"
                        />
                      )}
                      <div className="flex justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setAddWordListId(null)}
                          className="rounded-xl px-3 py-1.5 text-xs text-stone-500"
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

                  {/* Bulk import inline form */}
                  {importListId === list.id && (
                    <form
                      onSubmit={handleRunImport}
                      className="p-3.5 pt-3 space-y-2 border-t border-stone-100 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-950/40"
                    >
                      <p className="text-xs font-medium">
                        Bulk import — one pair per line (`italian, english` or tab-separated)
                      </p>
                      <textarea
                        rows={4}
                        value={importText}
                        onChange={(e) => setImportText(e.target.value)}
                        placeholder={"caffè, coffee\nconto, bill\nscusi, excuse me"}
                        className="w-full rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-sm font-mono"
                      />
                      {importStatus && (
                        <p className="text-xs text-teal-700 dark:text-teal-300">
                          {importStatus}
                        </p>
                      )}
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setImportListId(null)}
                          className="rounded-xl px-3 py-1.5 text-xs text-stone-500"
                        >
                          Close
                        </button>
                        <button
                          type="submit"
                          className="rounded-xl bg-teal-700 text-white px-4 py-1.5 text-xs font-medium"
                        >
                          Import words
                        </button>
                      </div>
                    </form>
                  )}

                  {/* Words inside list */}
                  {expanded && list.words.length > 0 && (
                    <ul className="border-t border-stone-100 dark:border-stone-800 divide-y divide-stone-100 dark:divide-stone-800 max-h-64 overflow-y-auto px-3.5">
                      {list.words.map((w) => (
                        <li
                          key={w.id}
                          className="py-2.5 flex items-center justify-between gap-2 text-sm"
                        >
                          <div className="min-w-0">
                            <span className="font-medium">{w.word}</span>
                            <span className="text-stone-400 mx-1.5">—</span>
                            <span className="text-stone-600 dark:text-stone-300">
                              {w.translation}
                            </span>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => speakItalian(w.word)}
                              className="p-1 text-stone-400 hover:text-teal-600"
                            >
                              <Volume2 className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteWord(w.id)}
                              className="p-1 text-stone-400 hover:text-rose-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Dictionary Search across all 16,887 Italian WordBank entries */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold tracking-tight flex items-center gap-1.5">
              <BookOpen className="h-4 w-4 text-teal-700 dark:text-teal-400" />
              Dictionary search
            </h2>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              Search Italian or English across all levels
            </p>
          </div>
          {addedFeedback && (
            <span className="text-xs font-medium text-teal-700 dark:text-teal-300">
              Added {addedFeedback}
            </span>
          )}
        </div>

        <div className="relative">
          <Search className="h-4 w-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={searchQuery}
            onFocus={ensureDictionaryLoaded}
            onChange={(e) => {
              ensureDictionaryLoaded();
              setSearchQuery(e.target.value);
            }}
            placeholder="Search Italian or English word..."
            className="w-full rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 pl-10 pr-4 py-2.5 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
          />
        </div>

        {loadingDict && (
          <p className="text-xs text-stone-500">Loading Italian dictionary...</p>
        )}

        {searchResults.length > 0 && (
          <ul className="rounded-2xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 divide-y divide-stone-100 dark:divide-stone-800">
            {searchResults.map((entry) => (
              <li
                key={entry.id}
                className="p-3 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-sm">
                      {formatItalianWithArticle(entry.word, entry.article)}
                    </span>
                    <span className="rounded-md bg-teal-50 dark:bg-teal-950/70 text-teal-800 dark:text-teal-300 px-1.5 py-0.5 text-[10px] font-semibold">
                      {entry.level}
                    </span>
                    {entry.pos !== "other" && (
                      <span className="text-[11px] text-stone-400">
                        {entry.pos}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-stone-600 dark:text-stone-300 mt-0.5">
                    {entry.translation}
                  </p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => speakItalian(entry.word)}
                    className="rounded-lg p-1.5 text-stone-400 hover:text-teal-700"
                    aria-label="Pronounce word"
                  >
                    <Volume2 className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleQuickAddFromDictionary(entry)}
                    className="rounded-lg p-1.5 text-stone-500 hover:text-teal-700 hover:bg-teal-50 dark:hover:bg-teal-950/50"
                    title="Save to your word list"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
