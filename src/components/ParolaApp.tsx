"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, BarChart3, LogOut, Moon, Sun } from "lucide-react";
import { useTheme } from "./ThemeProvider";
import { DecksHomeView, type SelectedDeck } from "./DecksHomeView";
import { DeckDetailView } from "./DeckDetailView";
import { PracticeView } from "./PracticeView";
import { StatsView } from "./StatsView";
import { computeNextProgress, isMastered, isProblemWord } from "@/lib/srs";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import {
  CEFR_LEVELS,
  type AppStatePayload,
  type CardProgress,
  type CefrLevel,
  type CustomWordList,
  type Rating,
  type StudyCard,
  type UserPreferences,
  type WordBankEntry,
  type WordBankIndex,
} from "@/lib/types";
import {
  customWordToStudyCard,
  fetchWordBankIndex,
  fetchWordBankLevel,
  loadWordBankLevels,
  wordBankToStudyCard,
} from "@/lib/wordbank-client";

type Screen =
  | { kind: "home" }
  | { kind: "deck"; deck: SelectedDeck }
  | { kind: "practice"; deck: SelectedDeck; mode: "srs" | "quick" | "refresher" }
  | { kind: "stats" };

const LEVEL_SUBTITLES: Record<CefrLevel, string> = {
  A1: "Italian WordBank · Beginner essentials",
  A2: "Italian WordBank · Everyday basics",
  B1: "Italian WordBank · Intermediate",
  B2: "Italian WordBank · Upper intermediate",
  C1: "Italian WordBank · Advanced",
  C2: "Italian WordBank · Rare & nuanced",
};

const EMPTY_STATE: AppStatePayload = {
  authEnabled: false,
  user: null,
  preferences: {
    selectedLevels: ["A1", "A2"],
    direction: "en-it",
    sessionSize: 20,
    autoAudio: false,
    maxIntervalDays: 90,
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
  const [screen, setScreen] = useState<Screen>({ kind: "home" });
  const [appState, setAppState] = useState<AppStatePayload>(EMPTY_STATE);
  const [wordBankIndex, setWordBankIndex] = useState<WordBankIndex | null>(null);
  const [loadedLevels, setLoadedLevels] = useState<
    Partial<Record<CefrLevel, WordBankEntry[]>>
  >({});
  const [loadingDeck, setLoadingDeck] = useState(false);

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
    void refreshState();
    void fetchWordBankIndex()
      .then(setWordBankIndex)
      .catch(() => undefined);
  }, [refreshState]);

  // Lazy-load the WordBank JSON needed for the selected deck
  const activeDeck =
    screen.kind === "deck" || screen.kind === "practice" ? screen.deck : null;

  useEffect(() => {
    if (!activeDeck) return;
    if (activeDeck.kind === "level") {
      const lvl = activeDeck.level;
      if (loadedLevels[lvl]) return;
      let cancelled = false;
      setLoadingDeck(true);
      fetchWordBankLevel(lvl)
        .then((entries) => {
          if (!cancelled) {
            setLoadedLevels((prev) => ({ ...prev, [lvl]: entries }));
          }
        })
        .finally(() => {
          if (!cancelled) setLoadingDeck(false);
        });
      return () => {
        cancelled = true;
      };
    }

    if (activeDeck.kind === "problem") {
      const missing = CEFR_LEVELS.filter((l) => !loadedLevels[l]);
      if (missing.length === 0) return;
      let cancelled = false;
      setLoadingDeck(true);
      loadWordBankLevels(missing)
        .then((entries) => {
          if (cancelled) return;
          const byLevel: Partial<Record<CefrLevel, WordBankEntry[]>> = {};
          for (const l of missing) byLevel[l] = [];
          for (const e of entries) byLevel[e.level]?.push(e);
          setLoadedLevels((prev) => ({ ...prev, ...byLevel }));
        })
        .finally(() => {
          if (!cancelled) setLoadingDeck(false);
        });
      return () => {
        cancelled = true;
      };
    }
  }, [activeDeck, loadedLevels]);

  const excludedSet = useMemo(
    () => new Set(appState.excludedKeys),
    [appState.excludedKeys],
  );

  const customMasteredByListId = useMemo(() => {
    const map: Record<string, { mastered: number; practiced: number }> = {};
    for (const list of appState.lists) {
      let mastered = 0;
      let practiced = 0;
      for (const w of list.words) {
        const p = appState.progress[`cw:${w.id}`];
        if (!p) continue;
        practiced += 1;
        if (isMastered(p)) mastered += 1;
      }
      map[list.id] = { mastered, practiced };
    }
    return map;
  }, [appState.lists, appState.progress]);

  const activeDeckInfo = useMemo<{
    title: string;
    subtitle: string;
    cards: StudyCard[];
    isCustomList: boolean;
  }>(() => {
    if (!activeDeck) {
      return { title: "", subtitle: "", cards: [], isCustomList: false };
    }
    if (activeDeck.kind === "level") {
      const entries = loadedLevels[activeDeck.level] ?? [];
      const cards = entries
        .filter((e) => !excludedSet.has(e.id))
        .map(wordBankToStudyCard);
      return {
        title: `Italian ${activeDeck.level}`,
        subtitle: LEVEL_SUBTITLES[activeDeck.level],
        cards,
        isCustomList: false,
      };
    }
    if (activeDeck.kind === "custom") {
      const list = appState.lists.find((l) => l.id === activeDeck.listId);
      if (!list) {
        return { title: "Word list", subtitle: "", cards: [], isCustomList: true };
      }
      return {
        title: list.name,
        subtitle: `Custom word list · ${list.words.length} ${
          list.words.length === 1 ? "word" : "words"
        }`,
        cards: list.words.map((w) => customWordToStudyCard(w, list)),
        isCustomList: true,
      };
    }

    // Problem words across all loaded wordbank levels + custom lists
    const allByKey = new Map<string, StudyCard>();
    for (const lvl of CEFR_LEVELS) {
      for (const e of loadedLevels[lvl] ?? []) {
        if (!excludedSet.has(e.id)) allByKey.set(e.id, wordBankToStudyCard(e));
      }
    }
    for (const list of appState.lists) {
      for (const w of list.words) {
        allByKey.set(`cw:${w.id}`, customWordToStudyCard(w, list));
      }
    }
    const problems: Array<{ card: StudyCard; score: number }> = [];
    for (const p of Object.values(appState.progress)) {
      if (!isProblemWord(p)) continue;
      const card = allByKey.get(p.cardKey);
      if (card) problems.push({ card, score: p.problemScore });
    }
    problems.sort((a, b) => b.score - a.score);
    return {
      title: "Problem words",
      subtitle: "Words you rated 1 or 2 recently",
      cards: problems.map((x) => x.card),
      isCustomList: false,
    };
  }, [activeDeck, loadedLevels, excludedSet, appState.lists, appState.progress]);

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

  const handleRateCard = useCallback(
    (card: StudyCard, rating: Rating, mode: "srs" | "quick") => {
      if (mode === "srs") {
        setAppState((prev) => {
          const nextProg = computeNextProgress({
            cardKey: card.cardKey,
            source: card.source,
            cefrLevel: card.level,
            previous: prev.progress[card.cardKey] ?? null,
            rating,
            maxIntervalDays: prev.preferences.maxIntervalDays,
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
        .then(
          (
            data: {
              progress: CardProgress | null;
              stats: AppStatePayload["stats"];
            } | null,
          ) => {
            if (!data) return;
            setAppState((prev) => ({
              ...prev,
              progress: data.progress
                ? { ...prev.progress, [data.progress.cardKey]: data.progress }
                : prev.progress,
              stats: data.stats,
            }));
          },
        );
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

  const handleDeleteList = useCallback(async (listId: string) => {
    setAppState((prev) => ({
      ...prev,
      lists: prev.lists.filter((l) => l.id !== listId),
    }));
    setScreen({ kind: "home" });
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
      if (res.ok) await refreshState();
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

  const handleDeleteWord = useCallback(async (wordId: string) => {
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
  }, []);

  async function handleSignOut() {
    const supabase = createBrowserSupabaseClient();
    if (supabase) {
      await supabase.auth.signOut();
      router.push("/login");
      router.refresh();
    }
  }

  return (
    <div className="min-h-dvh flex flex-col max-w-lg mx-auto">
      {/* Minimal Header */}
      <header className="sticky top-0 z-20 safe-pt bg-stone-50/90 dark:bg-stone-950/90 backdrop-blur-md px-4 py-3 flex items-center justify-between">
        <button
          type="button"
          onClick={() => setScreen({ kind: "home" })}
          className="flex items-center gap-2 text-left"
        >
          <span className="h-7 w-7 rounded-lg bg-teal-700 text-white font-bold text-xs flex items-center justify-center">
            P
          </span>
          <span className="font-semibold tracking-tight text-base">Parola</span>
        </button>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() =>
              setScreen((prev) =>
                prev.kind === "stats" ? { kind: "home" } : { kind: "stats" },
              )
            }
            aria-label="View stats"
            title="Progress & stats"
            className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium transition ${
              screen.kind === "stats"
                ? "bg-teal-700 text-white"
                : "text-stone-600 dark:text-stone-300 hover:bg-stone-200/60 dark:hover:bg-stone-800"
            }`}
          >
            <BarChart3 className="h-4 w-4" />
            <span className="tabular-nums">{appState.stats.knowledgeScore}</span>
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle theme"
            className="rounded-xl p-2 text-stone-500 hover:bg-stone-200/60 dark:text-stone-400 dark:hover:bg-stone-800 transition"
          >
            {mounted && theme === "dark" ? (
              <Sun className="h-4 w-4" />
            ) : (
              <Moon className="h-4 w-4" />
            )}
          </button>

          {appState.authEnabled && appState.user && (
            <button
              type="button"
              onClick={handleSignOut}
              title={`Sign out (${appState.user.email ?? appState.user.name})`}
              className="rounded-xl p-2 text-stone-500 hover:bg-stone-200/60 dark:text-stone-400 dark:hover:bg-stone-800 transition"
            >
              <LogOut className="h-4 w-4" />
            </button>
          )}
        </div>
      </header>

      <main className="flex-1 px-4 pt-2 pb-10">
        {screen.kind === "home" && (
          <DecksHomeView
            wordBankIndex={wordBankIndex}
            lists={appState.lists}
            stats={appState.stats}
            customMasteredByListId={customMasteredByListId}
            onSelectDeck={(deck) => setScreen({ kind: "deck", deck })}
            onCreateList={handleCreateList}
          />
        )}

        {screen.kind === "deck" && (() => {
          const currentDeck = screen.deck;
          const customListId =
            currentDeck.kind === "custom" ? currentDeck.listId : null;
          return (
            <DeckDetailView
              title={activeDeckInfo.title}
              subtitle={activeDeckInfo.subtitle}
              cards={activeDeckInfo.cards}
              loading={loadingDeck}
              isCustomList={activeDeckInfo.isCustomList}
              progressMap={appState.progress}
              onBack={() => setScreen({ kind: "home" })}
              onStartPractice={(mode) =>
                setScreen({ kind: "practice", deck: currentDeck, mode })
              }
              onAddWord={
                customListId
                  ? (payload) => handleAddWord(customListId, payload)
                  : undefined
              }
              onBulkImport={
                customListId
                  ? (items) => handleBulkImport(customListId, items)
                  : undefined
              }
              onDeleteWord={customListId ? handleDeleteWord : undefined}
              onDeleteList={
                customListId ? () => handleDeleteList(customListId) : undefined
              }
            />
          );
        })()}

        {screen.kind === "practice" && (
          <PracticeView
            deckTitle={
              screen.mode === "refresher"
                ? `${activeDeckInfo.title} · Refresher`
                : activeDeckInfo.title
            }
            cards={activeDeckInfo.cards}
            mode={screen.mode}
            progressMap={appState.progress}
            preferences={appState.preferences}
            stats={appState.stats}
            onBack={() => setScreen({ kind: "deck", deck: screen.deck })}
            onUpdatePreferences={handleUpdatePreferences}
            onRateCard={handleRateCard}
            onExcludeCard={handleExcludeCard}
            onUndoExclude={handleRestoreExcluded}
          />
        )}

        {screen.kind === "stats" && (
          <div className="space-y-4">
            <button
              type="button"
              onClick={() => setScreen({ kind: "home" })}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-50"
            >
              <ArrowLeft className="h-4 w-4" />
              All word lists
            </button>
            <StatsView
              stats={appState.stats}
              wordBankIndex={wordBankIndex}
              preferences={appState.preferences}
              excludedKeys={appState.excludedKeys}
              onRestoreExcluded={handleRestoreExcluded}
              onUpdatePreferences={handleUpdatePreferences}
            />
          </div>
        )}
      </main>
    </div>
  );
}
