"use client";

import type {
  CefrLevel,
  CustomWord,
  CustomWordList,
  StudyCard,
  WordBankEntry,
  WordBankIndex,
} from "./types";

const levelCache = new Map<CefrLevel, Promise<WordBankEntry[]>>();
let indexPromise: Promise<WordBankIndex> | null = null;

export function fetchWordBankIndex(): Promise<WordBankIndex> {
  if (!indexPromise) {
    indexPromise = fetch("/wordbank/index.json").then((res) => {
      if (!res.ok) throw new Error("Failed to load wordbank index");
      return res.json() as Promise<WordBankIndex>;
    });
  }
  return indexPromise;
}

export function fetchWordBankLevel(level: CefrLevel): Promise<WordBankEntry[]> {
  let cached = levelCache.get(level);
  if (!cached) {
    cached = fetch(`/wordbank/${level}.json`).then((res) => {
      if (!res.ok) throw new Error(`Failed to load ${level} wordbank`);
      return res.json() as Promise<WordBankEntry[]>;
    });
    levelCache.set(level, cached);
  }
  return cached;
}

export async function loadWordBankLevels(
  levels: CefrLevel[],
): Promise<WordBankEntry[]> {
  const chunks = await Promise.all(levels.map((l) => fetchWordBankLevel(l)));
  return chunks.flat();
}

export function italianArticleForNoun(
  word: string,
  gender?: "m" | "f" | null,
): string | null {
  if (gender !== "m" && gender !== "f") return null;
  const w = word.trim().toLowerCase();
  if (!w) return null;
  const first = w[0];
  const vowels = "aeiouàèéìòóù";
  if (vowels.includes(first)) return "l'";
  if (gender === "f") return "la";
  if (
    w.startsWith("z") ||
    w.startsWith("gn") ||
    w.startsWith("ps") ||
    w.startsWith("pn") ||
    w.startsWith("x") ||
    w.startsWith("y") ||
    (w.startsWith("s") && w.length > 1 && !vowels.includes(w[1]) && w[1] !== "h")
  ) {
    return "lo";
  }
  return "il";
}

export function formatItalianWithArticle(
  word: string,
  article?: string | null,
): string {
  if (!article) return word;
  if (article === "l'") return `l'${word}`;
  return `${article} ${word}`;
}

export function wordBankToStudyCard(entry: WordBankEntry): StudyCard {
  return {
    cardKey: entry.id,
    source: "wordbank",
    word: entry.word,
    translation: entry.translation,
    level: entry.level,
    pos: entry.pos,
    gender: entry.gender ?? null,
    article: entry.article ?? null,
    exampleIt: entry.exampleIt,
    exampleEn: entry.exampleEn,
    rank: entry.rank,
  };
}

export function customWordToStudyCard(
  word: CustomWord,
  list: CustomWordList,
): StudyCard {
  return {
    cardKey: `cw:${word.id}`,
    source: "custom",
    word: word.word,
    translation: word.translation,
    level: null,
    listId: list.id,
    listName: list.name,
    pos: word.pos,
    gender: word.gender,
    article: word.pos === "noun" ? italianArticleForNoun(word.word, word.gender) : null,
    exampleIt: word.exampleIt,
    exampleEn: word.exampleEn,
    notes: word.notes,
  };
}

export function speakItalian(text: string): void {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  const cleaned = text.trim();
  if (!cleaned) return;
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(cleaned);
    utterance.lang = "it-IT";
    utterance.rate = 0.92;
    const voices = window.speechSynthesis.getVoices();
    const italianVoice =
      voices.find((v) => v.lang.toLowerCase() === "it-it" && v.localService) ||
      voices.find((v) => v.lang.toLowerCase().startsWith("it"));
    if (italianVoice) {
      utterance.voice = italianVoice;
    }
    window.speechSynthesis.speak(utterance);
  } catch {
    // Ignore browser speech synthesis failures
  }
}
