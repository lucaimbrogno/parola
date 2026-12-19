export type CefrLevel = "A1" | "A2" | "B1" | "B2" | "C1" | "C2";

export const CEFR_LEVELS: CefrLevel[] = ["A1", "A2", "B1", "B2", "C1", "C2"];

export type PracticeDirection = "en-it" | "it-en";

export type Rating = 1 | 2 | 3 | 4 | 5;

export interface WordBankEntry {
  id: string; // e.g. "wb:casa"
  word: string;
  translation: string;
  level: CefrLevel;
  pos: string;
  rank: number;
  exampleIt: string;
  exampleEn: string;
  gender?: "m" | "f";
  article?: string;
}

export interface WordBankIndex {
  language: string;
  languageName: string;
  totalWords: number;
  levels: Record<CefrLevel, number>;
  sources: string[];
}

export interface CustomWordList {
  id: string;
  name: string;
  description: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  words: CustomWord[];
}

export interface CustomWord {
  id: string; // raw id; cardKey is "cw:<id>"
  listId: string;
  word: string;
  translation: string;
  pos: string;
  gender: "m" | "f" | null;
  exampleIt: string;
  exampleEn: string;
  notes: string;
  createdAt: string;
}

export interface StudyCard {
  cardKey: string; // "wb:<word>" or "cw:<id>"
  source: "wordbank" | "custom";
  word: string;
  translation: string;
  level: CefrLevel | null;
  listId?: string;
  listName?: string;
  pos: string;
  gender?: "m" | "f" | null;
  article?: string | null;
  exampleIt: string;
  exampleEn: string;
  notes?: string;
  rank?: number;
}

export interface CardProgress {
  cardKey: string;
  source: "wordbank" | "custom";
  cefrLevel: CefrLevel | null;
  reps: number;
  lapses: number;
  streak: number;
  ease: number;
  intervalDays: number;
  stabilityDays: number;
  lastRating: number;
  problemScore: number;
  dueAt: string;
  lastReviewedAt: string;
}

export interface UserPreferences {
  selectedLevels: CefrLevel[];
  direction: PracticeDirection;
  sessionSize: number;
  autoAudio: boolean;
  maxIntervalDays: number; // 0 = no cap
}

export interface DailyActivity {
  date: string; // YYYY-MM-DD
  reviews: number;
}

export interface VocabStats {
  knowledgeScore: number;
  todayReviews: number;
  dailyStreak: number;
  totalPracticed: number;
  masteredCount: number;
  learningCount: number;
  problemCount: number;
  levelMastery: Record<
    CefrLevel,
    { practiced: number; mastered: number; knowledge: number }
  >;
  last7Days: DailyActivity[];
}

export interface AppStatePayload {
  authEnabled: boolean;
  user: {
    id: string;
    email: string | null;
    name: string;
  } | null;
  preferences: UserPreferences;
  lists: CustomWordList[];
  progress: Record<string, CardProgress>;
  excludedKeys: string[];
  stats: VocabStats;
}
