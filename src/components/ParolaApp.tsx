"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  BarChart3,
  Layers,
  ListChecks,
  LogOut,
  Moon,
  Sun,
} from "lucide-react";
import { useTheme } from "./ThemeProvider";
import { PracticeView, type QuickScope } from "./PracticeView";
import { ListsView } from "./ListsView";
import { StatsView } from "./StatsView";
import { computeNextProgress, isProblemWord } from "@/lib/srs";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import type {
  AppStatePayload,
  CardProgress,
  CefrLevel,
  CustomWordList,
  Rating,
  StudyCard,
  UserPreferences,
  WordBankEntry,
  WordBankIndex,
} from "@/lib/types";
import {
  customWordToStudyCard,
  fetchWordBankIndex,
  loadWordBankLevels,
  wordBankToStudyCard,
} from "@/lib/wordbank-client";

type Tab = "practice" | "lists" | "stats";

const EMPTY_STATE: AppStatePayload = {
  authEnabled: false,
  user: null,
  preferences: {
    selectedLevels: ["A1", "A2"],
    direction: "en-it",
    sessionSize: 20,
    autoAudio: false,
  },
  lists: [],
  progress: {},
  excludedKeys: [],
  stats: {
    knowledgeScore: 0,
    todayReviews: 0,
    dailyStreak: 0,
    totalPracticed: 0,
    masteredCount: 0,
    learningCount: 0,
    problemCount: 0,
    levelMastery: {
      A1: { practiced: 0, mastered: 0, knowledge: 0 },
      A2: { practiced: 0, mastered: 0, knowledge: 0 },
      B1: { practiced: 0, mastered: 0, knowledge: 0 },
      B2: { practiced: 0, mastered: 0, knowledge: 0 },
      C1: { practiced: 0, mastered: 0, knowledge: 0 },
      C2: { practiced: 0, mastered: 0, knowledge: 0 },
    },
    last7Days: [],
  },
};

export function ParolaApp() {
  const router = useRouter();
  const { theme, mounted, toggleTheme } = useTheme();
  const [tab, setTab] = useState<Tab>("practice");
  const [appState, setAppState] = useState<AppStatePayload>(EMPTY_STATE);
  const [loadingState, setLoadingState] = useState(true);
  const [wordBankIndex, setWordBankIndex] = useState<WordBankIndex | null>(null);
  const [wordBankEntries, setWordBankEntries] = useState<WordBankEntry[]>([]);
  const [loadingWordBank, setLoadingWordBank] = useState(true);
  const [practiceLaunch, setPracticeLaunch] = useState<{
    mode: "srs" | "quick";
    scope: QuickScope;
  }>({ mode: "srs", scope: { kind: "active" } });

  const refreshState = useCallback(async () => {
    const res = await fetch("/api/state", { cache: "no-store" });
    if (res.status === 401) {
      router.push("/login");
      return;
    }
    if (!res.ok) return;
    const data = (await res.json()) as AppStatePayload;
    setAppState(data);
  }, [router]);

  useEffect(() => {
    Promise.all([
      refreshState(),
      fetchWordBankIndex()
        .then(setWordBankIndex)
        .catch(() => undefined),
    ]).finally(() => setLoadingState(false));
  }, [refreshState]);

  // Load selected CEFR levels whenever selectedLevels change
  const selectedLevelsKey = appState.preferences.selectedLevels.join(",");
  useEffect(() => {
    const levels = appState.preferences.selectedLevels;
    if (levels.length === 0) {
      setWordBankEntries([]);
      setLoadingWordBank(false);
      return;
    }
    let cancelled = false;
    setLoadingWordBank(true);
    loadWordBankLevels(levels)
      .then((entries) => {
        if (!cancelled) setWordBankEntries(entries);
      })
      .finally(() => {
        if (!cancelled) setLoadingWordBank(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedLevelsKey, appState.preferences.selectedLevels]);

  const excludedSet = useMemo(
    () => new Set(appState.excludedKeys),
    [appState.excludedKeys],
  );

  const customListCardsByListId = useMemo(() => {
    const map: Record<string, StudyCard[]> = {};
    for (const list of appState.lists) {
      map[list.id] = list.words.map((w) => customWordToStudyCard(w, list));
    }
    return map;
  }, [appState.lists]);

  const activePool = useMemo(() => {
    const cards: StudyCard[] = [];
    for (const entry of wordBankEntries) {
      if (!excludedSet.has(entry.id)) {
        cards.push(wordBankToStudyCard(entry));
      }
    }
    for (const list of appState.lists) {
      if (!list.isActive) continue;
      for (const w of list.words) {
        cards.push(customWordToStudyCard(w, list));
      }
    }
    return cards;
  }, [wordBankEntries, excludedSet, appState.lists]);

  const problemCards = useMemo(() => {
    const cardByKey = new Map<string, StudyCard>();
    for (const c of activePool) cardByKey.set(c.cardKey, c);
    for (const list of appState.lists) {
      for (const w of list.words) {
        const card = customWordToStudyCard(w, list);
        cardByKey.set(card.cardKey, card);
      }
    }

    const problems: Array<{ card: StudyCard; score: number }> = [];
    for (const prog of Object.values(appState.progress)) {
      if (!isProblemWord(prog)) continue;
      const card = cardByKey.get(prog.cardKey);
      if (card) {
        problems.push({ card, score: prog.problemScore });
      }
    }
    problems.sort((a, b) => b.score - a.score);
    return problems.map((p) => p.card);
  }, [activePool, appState.lists, appState.progress]);

  const handleUpdatePreferences = useCallback(
    (patch: Partial<UserPreferences>) => {
      setAppState((prev) => ({
        ...prev,
        preferences: { ...prev.preferences, ...patch },
      }));
      void fetch("/api/preferences", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
    },
    [],
  );

  const handleToggleLevel = useCallback(
    (level: CefrLevel) => {
      const current = appState.preferences.selectedLevels;
      const exists = current.includes(level);
      const next = exists
        ? current.filter((l) => l !== level)
        : [...current, level];
      handleUpdatePreferences({ selectedLevels: next });
    },
    [appState.preferences.selectedLevels, handleUpdatePreferences],
  );

  const handleRateCard = useCallback(
    (card: StudyCard, rating: Rating, mode: "srs" | "quick") => {
      // Optimistic local state update for instant zero-latency feel
      if (mode === "srs") {
        setAppState((prev) => {
          const nextProg = computeNextProgress({
            cardKey: card.cardKey,
            source: card.source,
            cefrLevel: card.level,
            previous: prev.progress[card.cardKey] ?? null,
            rating,
          });
          return {
            ...prev,
            progress: { ...prev.progress, [card.cardKey]: nextProg },
            stats: {
              ...prev.stats,
              todayReviews: prev.stats.todayReviews + 1,
            },
          };
        });
      }

      void fetch("/api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cardKey: card.cardKey,
          source: card.source,
          cefrLevel: card.level,
          rating,
          direction: appState.preferences.direction,
          mode,
        }),
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data: { progress: CardProgress | null; stats: AppStatePayload["stats"] } | null) => {
          if (!data) return;
          setAppState((prev) => ({
            ...prev,
            progress: data.progress
              ? { ...prev.progress, [data.progress.cardKey]: data.progress }
              : prev.progress,
            stats: data.stats,
          }));
        });
    },
    [appState.preferences.direction],
  );

  const handleExcludeCard = useCallback((cardKey: string) => {
    setAppState((prev) => ({
      ...prev,
      excludedKeys: prev.excludedKeys.includes(cardKey)
        ? prev.excludedKeys
        : [cardKey, ...prev.excludedKeys],
    }));
    void fetch("/api/excluded", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cardKey }),
    });
  }, []);

  const handleRestoreExcluded = useCallback((cardKey: string) => {
    setAppState((prev) => ({
      ...prev,
      excludedKeys: prev.excludedKeys.filter((k) => k !== cardKey),
    }));
    void fetch(`/api/excluded?cardKey=${encodeURIComponent(cardKey)}`, {
      method: "DELETE",
    });
  }, []);

  const handleCreateList = useCallback(
    async (name: string): Promise<CustomWordList | null> => {
      const res = await fetch("/api/lists", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as { list: CustomWordList };
      setAppState((prev) => ({ ...prev, lists: [data.list, ...prev.lists] }));
      return data.list;
    },
    [],
  );

  const handleToggleListActive = useCallback(
    async (listId: string, isActive: boolean) => {
      setAppState((prev) => ({
        ...prev,
        lists: prev.lists.map((l) =>
          l.id === listId ? { ...l, isActive } : l,
        ),
      }));
      await fetch(`/api/lists/${encodeURIComponent(listId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive }),
      });
    },
    [],
  );

  const handleDeleteList = useCallback(async (listId: string) => {
    setAppState((prev) => ({
      ...prev,
      lists: prev.lists.filter((l) => l.id !== listId),
    }));
    await fetch(`/api/lists/${encodeURIComponent(listId)}`, {
      method: "DELETE",
    });
  }, []);

  const handleAddWord = useCallback(
    async (
      listId: string,
      payload: {
        word: string;
        translation: string;
        pos: string;
        gender: "m" | "f" | null;
        exampleIt: string;
        exampleEn: string;
      },
    ) => {
      const res = await fetch(
        `/api/lists/${encodeURIComponent(listId)}/words`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
      );
      if (!res.ok) return;
      await refreshState();
    },
    [refreshState],
  );

  const handleBulkImport = useCallback(
    async (
      listId: string,
      items: Array<{ word: string; translation: string }>,
    ): Promise<number> => {
      const res = await fetch(
        `/api/lists/${encodeURIComponent(listId)}/words`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ items }),
        },
      );
      if (!res.ok) return 0;
      const data = (await res.json()) as { count: number };
      await refreshState();
      return data.count ?? 0;
    },
    [refreshState],
  );

  const handleDeleteWord = useCallback(
    async (wordId: string) => {
      setAppState((prev) => ({
        ...prev,
        lists: prev.lists.map((l) => ({
          ...l,
          words: l.words.filter((w) => w.id !== wordId),
        })),
      }));
      await fetch(`/api/words/${encodeURIComponent(wordId)}`, {
        method: "DELETE",
      });
    },
    [],
  );

  async function handleSignOut() {
    const supabase = createBrowserSupabaseClient();
    if (supabase) {
      await supabase.auth.signOut();
      router.push("/login");
      router.refresh();
    }
  }

  return (
    <div className="min-h-dvh flex flex-col max-w-xl mx-auto">
      {/* Header */}
      <header className="sticky top-0 z-20 safe-pt bg-stone-50/90 dark:bg-stone-950/90 backdrop-blur-md border-b border-stone-200/70 dark:border-stone-800/70 px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="h-8 w-8 rounded-xl bg-teal-700 text-white font-bold text-sm flex items-center justify-center shadow-2xs">
            P
          </div>
          <div>
            <span className="font-semibold tracking-tight text-base">
              Parola
            </span>
            <span className="ml-2 text-[11px] rounded-md bg-stone-200/70 dark:bg-stone-800 px-1.5 py-0.5 text-stone-600 dark:text-stone-300 font-medium">
              IT
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {appState.stats.knowledgeScore > 0 && (
            <button
              type="button"
              onClick={() => setTab("stats")}
              className="rounded-xl bg-teal-50 dark:bg-teal-950/60 border border-teal-200/70 dark:border-teal-900 px-2.5 py-1 text-xs font-semibold text-teal-800 dark:text-teal-300 tabular-nums"
              title="Knowledge score (14-day retention estimate)"
            >
              {appState.stats.knowledgeScore} words
            </button>
          )}
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle light and dark theme"
            className="rounded-xl p-2 text-stone-500 hover:bg-stone-200/60 dark:text-stone-400 dark:hover:bg-stone-800 transition"
          >
            {mounted && theme === "dark" ? (
              <Sun className="h-4.5 w-4.5" />
            ) : (
              <Moon className="h-4.5 w-4.5" />
            )}
          </button>
          {appState.authEnabled && appState.user && (
            <button
              type="button"
              onClick={handleSignOut}
              title={`Sign out (${appState.user.email ?? appState.user.name})`}
              className="rounded-xl p-2 text-stone-500 hover:bg-stone-200/60 dark:text-stone-400 dark:hover:bg-stone-800 transition"
            >
              <LogOut className="h-4.5 w-4.5" />
            </button>
          )}
        </div>
      </header>

      {/* Main content */}
      <main className="flex-1 px-4 pt-4 pb-24">
        {tab === "practice" && (
          <PracticeView
            pool={activePool}
            problemCards={problemCards}
            customListCardsByListId={customListCardsByListId}
            progressMap={appState.progress}
            preferences={appState.preferences}
            stats={appState.stats}
            loadingPool={loadingState || loadingWordBank}
            initialMode={practiceLaunch.mode}
            initialQuickScope={practiceLaunch.scope}
            onUpdatePreferences={handleUpdatePreferences}
            onRateCard={handleRateCard}
            onExcludeCard={handleExcludeCard}
            onUndoExclude={handleRestoreExcluded}
            onOpenLists={() => setTab("lists")}
          />
        )}

        {tab === "lists" && (
          <ListsView
            wordBankIndex={wordBankIndex}
            preferences={appState.preferences}
            lists={appState.lists}
            stats={appState.stats}
            problemCards={problemCards}
            onToggleLevel={handleToggleLevel}
            onCreateList={handleCreateList}
            onToggleListActive={handleToggleListActive}
            onDeleteList={handleDeleteList}
            onAddWord={handleAddWord}
            onBulkImport={handleBulkImport}
            onDeleteWord={handleDeleteWord}
            onStartQuickReview={(scope) => {
              setPracticeLaunch({ mode: "quick", scope });
              setTab("practice");
            }}
          />
        )}

        {tab === "stats" && (
          <StatsView
            stats={appState.stats}
            wordBankIndex={wordBankIndex}
            preferences={appState.preferences}
            excludedKeys={appState.excludedKeys}
            onRestoreExcluded={handleRestoreExcluded}
            onUpdatePreferences={handleUpdatePreferences}
          />
        )}
      </main>

      {/* Mobile bottom tab bar */}
      <nav className="fixed bottom-0 inset-x-0 z-20 bg-white/95 dark:bg-stone-900/95 backdrop-blur-md border-t border-stone-200 dark:border-stone-800 safe-pb">
        <div className="max-w-xl mx-auto grid grid-cols-3">
          {(
            [
              { id: "practice", label: "Practice", icon: Layers },
              { id: "lists", label: "Word lists", icon: ListChecks },
              { id: "stats", label: "Stats", icon: BarChart3 },
            ] as const
          ).map(({ id, label, icon: Icon }) => {
            const active = tab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  if (id === "practice") {
                    setPracticeLaunch({ mode: "srs", scope: { kind: "active" } });
                  }
                  setTab(id);
                }}
                className={`flex flex-col items-center justify-center py-2.5 gap-1 text-[11px] font-medium transition ${
                  active
                    ? "text-teal-700 dark:text-teal-400"
                    : "text-stone-400 dark:text-stone-500 hover:text-stone-700 dark:hover:text-stone-300"
                }`}
              >
                <Icon className="h-5 w-5" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
