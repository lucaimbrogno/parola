import type { CardProgress, CefrLevel, Rating, StudyCard } from "./types";

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const MS_PER_MINUTE = 60 * 1000;

export const RATING_META: Record<
  Rating,
  { label: string; shortLabel: string; hint: string }
> = {
  1: {
    label: "1 — No clue",
    shortLabel: "No clue",
    hint: "Did not have a clue",
  },
  2: {
    label: "2 — Wrong",
    shortLabel: "Wrong",
    hint: "Missed it, recognized after flipping",
  },
  3: {
    label: "3 — Hard",
    shortLabel: "Hard",
    hint: "Correct, recalled with serious difficulty",
  },
  4: {
    label: "4 — Good",
    shortLabel: "Good",
    hint: "Correct after some hesitation",
  },
  5: {
    label: "5 — Easy",
    shortLabel: "Easy",
    hint: "Easily recalled",
  },
};

export interface ReviewComputationInput {
  cardKey: string;
  source: "wordbank" | "custom";
  cefrLevel: CefrLevel | null;
  previous: CardProgress | null;
  rating: Rating;
  maxIntervalDays?: number; // 0 or undefined = no cap
  now?: Date;
}

/**
 * Linguno-style 1-to-5 spaced repetition update.
 * - 1 (No clue) & 2 (Wrong): lapse -> short retry interval (minutes), raises problemScore.
 * - 3 (Hard): passes with modest interval growth.
 * - 4 (Good): passes with standard SM-2 style interval growth, reduces problemScore.
 * - 5 (Easy): passes with boosted interval & stability growth, quickly clears problemScore.
 */
export function computeNextProgress(input: ReviewComputationInput): CardProgress {
  const now = input.now ?? new Date();
  const prev = input.previous;
  const rating = input.rating;

  const prevReps = prev?.reps ?? 0;
  const prevLapses = prev?.lapses ?? 0;
  const prevStreak = prev?.streak ?? 0;
  const prevEase = prev?.ease ?? 2.5;
  const prevInterval = prev?.intervalDays ?? 0;
  const prevStability = prev?.stabilityDays ?? 0.5;
  const prevProblem = prev?.problemScore ?? 0;

  let reps = prevReps;
  let lapses = prevLapses;
  let streak = prevStreak;
  let ease = prevEase;
  let intervalDays = prevInterval;
  let stabilityDays = prevStability;
  let problemScore = prevProblem;
  let dueMs: number;

  if (rating === 1) {
    // Completely forgotten: reset streak, re-show in ~2 minutes
    lapses = prevLapses + 1;
    streak = 0;
    reps = 0;
    ease = Math.max(1.3, prevEase - 0.3);
    intervalDays = 2 / (24 * 60); // 2 minutes
    stabilityDays = Math.max(0.35, Math.min(prevStability * 0.35, 1.0));
    problemScore = Math.min(10, prevProblem + 2.5);
    dueMs = now.getTime() + 2 * MS_PER_MINUTE;
  } else if (rating === 2) {
    // Wrong, recognized after reveal: reset streak, re-show in ~10 minutes
    lapses = prevLapses + 1;
    streak = 0;
    reps = 0;
    ease = Math.max(1.3, prevEase - 0.2);
    intervalDays = 10 / (24 * 60); // 10 minutes
    stabilityDays = Math.max(0.5, Math.min(prevStability * 0.5, 1.5));
    problemScore = Math.min(10, prevProblem + 1.5);
    dueMs = now.getTime() + 10 * MS_PER_MINUTE;
  } else if (rating === 3) {
    // Correct with serious difficulty
    reps = prevReps + 1;
    streak = prevStreak + 1;
    ease = Math.max(1.3, prevEase - 0.08);
    if (reps === 1) {
      intervalDays = 0.5; // 12 hours
      stabilityDays = Math.max(1.5, prevStability * 1.3);
    } else if (reps === 2) {
      intervalDays = 2;
      stabilityDays = Math.max(3.0, prevStability * 1.45);
    } else {
      intervalDays = Math.max(prevInterval * 1.25, prevInterval + 1);
      stabilityDays = Math.max(prevStability * 1.35, intervalDays * 1.1);
    }
    problemScore = Math.max(0, prevProblem - 0.35);
    dueMs = now.getTime() + intervalDays * MS_PER_DAY;
  } else if (rating === 4) {
    // Correct after some hesitation
    reps = prevReps + 1;
    streak = prevStreak + 1;
    ease = Math.min(3.0, prevEase + 0.02);
    if (reps === 1) {
      intervalDays = 1;
      stabilityDays = Math.max(3.0, prevStability * 2.0);
    } else if (reps === 2) {
      intervalDays = 4;
      stabilityDays = Math.max(7.0, prevStability * 2.1);
    } else {
      intervalDays = Math.max(prevInterval * ease, prevInterval + 2);
      stabilityDays = Math.max(prevStability * 1.9, intervalDays * 1.25);
    }
    // Consecutive 4/5 streaks clear problem words quickly
    const decay = streak >= 2 ? 1.8 : 1.0;
    problemScore = Math.max(0, prevProblem - decay);
    dueMs = now.getTime() + intervalDays * MS_PER_DAY;
  } else {
    // Rating 5: easily recalled
    reps = prevReps + 1;
    streak = prevStreak + 1;
    ease = Math.min(3.2, prevEase + 0.14);
    if (reps === 1) {
      intervalDays = 3;
      stabilityDays = Math.max(7.0, prevStability * 3.0);
    } else if (reps === 2) {
      intervalDays = 8;
      stabilityDays = Math.max(16.0, prevStability * 2.6);
    } else {
      intervalDays = Math.max(prevInterval * ease * 1.25, prevInterval + 4);
      stabilityDays = Math.max(prevStability * 2.4, intervalDays * 1.45);
    }
    const decay = streak >= 2 ? 2.6 : 1.5;
    problemScore = Math.max(0, prevProblem - decay);
    dueMs = now.getTime() + intervalDays * MS_PER_DAY;
  }

  const capDays =
    typeof input.maxIntervalDays === "number" && input.maxIntervalDays > 0
      ? input.maxIntervalDays
      : null;

  if (capDays !== null && rating >= 3 && intervalDays > capDays) {
    intervalDays = capDays;
    dueMs = now.getTime() + intervalDays * MS_PER_DAY;
  }

  return {
    cardKey: input.cardKey,
    source: input.source,
    cefrLevel: input.cefrLevel,
    reps,
    lapses,
    streak,
    ease: round2(ease),
    intervalDays: round3(intervalDays),
    stabilityDays: round3(Math.min(3650, stabilityDays)),
    lastRating: rating,
    problemScore: round2(problemScore),
    dueAt: new Date(dueMs).toISOString(),
    lastReviewedAt: now.toISOString(),
  };
}

/**
 * Estimates probability [0, 1] of remembering this card 14 days from `now`
 * without further practice, matching Linguno's Knowledge Score definition.
 */
export function predictRetentionIn14Days(
  progress: CardProgress,
  now: Date = new Date(),
): number {
  if (progress.lastRating <= 2 && progress.streak === 0) {
    return 0;
  }
  const lastMs = new Date(progress.lastReviewedAt).getTime();
  const elapsedDays = Math.max(0, (now.getTime() - lastMs) / MS_PER_DAY);
  const stability = Math.max(0.25, progress.stabilityDays);
  const totalDays = elapsedDays + 14;
  return Math.pow(2, -totalDays / stability);
}

export function isMastered(progress: CardProgress): boolean {
  return progress.streak >= 2 && progress.intervalDays >= 4;
}

export function isProblemWord(progress: CardProgress): boolean {
  return progress.problemScore >= 1.25;
}

export function formatIntervalHint(intervalDays: number): string {
  if (intervalDays < 1 / 24) {
    const mins = Math.max(1, Math.round(intervalDays * 24 * 60));
    return `${mins}m`;
  }
  if (intervalDays < 1) {
    const hours = Math.max(1, Math.round(intervalDays * 24));
    return `${hours}h`;
  }
  if (intervalDays < 30) {
    return `${Math.round(intervalDays)}d`;
  }
  if (intervalDays < 365) {
    const months = (intervalDays / 30).toFixed(1).replace(/\.0$/, "");
    return `${months}mo`;
  }
  const years = (intervalDays / 365).toFixed(1).replace(/\.0$/, "");
  return `${years}y`;
}

/**
 * Picks the next best study card for spaced repetition mode.
 * Priority:
 * 1. Immediately due lapsed / short-interval cards (avoiding the just-seen card if alternatives exist)
 * 2. Overdue review cards (most overdue / highest problem score first)
 * 3. New cards (ordered by frequency rank, mixing in custom words first if available)
 * 4. If nothing is due and no new cards remain, the soonest upcoming card.
 */
export function selectNextSrsCard(
  pool: StudyCard[],
  progressMap: Record<string, CardProgress>,
  recentCardKeys: string[],
  now: Date = new Date(),
): StudyCard | null {
  if (pool.length === 0) return null;

  const nowMs = now.getTime();
  const lastSeen = recentCardKeys[recentCardKeys.length - 1] ?? null;
  const recentSet = new Set(recentCardKeys.slice(-3));

  const dueLapsed: Array<{ card: StudyCard; score: number }> = [];
  const dueReview: Array<{ card: StudyCard; score: number }> = [];
  const unseen: StudyCard[] = [];
  const upcoming: Array<{ card: StudyCard; dueMs: number }> = [];

  for (const card of pool) {
    const prog = progressMap[card.cardKey];
    if (!prog) {
      unseen.push(card);
      continue;
    }
    const dueMs = new Date(prog.dueAt).getTime();
    if (dueMs <= nowMs) {
      const overdueDays = (nowMs - dueMs) / MS_PER_DAY;
      const priority = overdueDays + prog.problemScore * 2;
      if (prog.lastRating <= 2 && prog.streak === 0) {
        dueLapsed.push({ card, score: priority });
      } else {
        dueReview.push({ card, score: priority });
      }
    } else {
      upcoming.push({ card, dueMs });
    }
  }

  // Prefer not showing the exact same card twice in a row
  const pickBest = (list: Array<{ card: StudyCard; score: number }>) => {
    list.sort((a, b) => b.score - a.score);
    const nonImmediate = list.find((x) => x.card.cardKey !== lastSeen);
    return nonImmediate?.card ?? list[0]?.card ?? null;
  };

  if (dueLapsed.length > 0) {
    const candidate = pickBest(dueLapsed);
    if (candidate && candidate.cardKey !== lastSeen) return candidate;
  }

  if (dueReview.length > 0) {
    return pickBest(dueReview);
  }

  if (unseen.length > 0) {
    // Prioritize custom words slightly, then sort by frequency rank
    unseen.sort((a, b) => {
      if (a.source !== b.source) return a.source === "custom" ? -1 : 1;
      return (a.rank ?? 999999) - (b.rank ?? 999999);
    });
    const fresh = unseen.find((c) => !recentSet.has(c.cardKey));
    return fresh ?? unseen[0];
  }

  if (dueLapsed.length > 0) {
    return dueLapsed[0].card;
  }

  upcoming.sort((a, b) => a.dueMs - b.dueMs);
  const nonRepeat = upcoming.find((u) => u.card.cardKey !== lastSeen);
  return nonRepeat?.card ?? upcoming[0]?.card ?? null;
}

/**
 * Picks the mastered card reviewed longest ago (skipping recently seen cards
 * in the current refresher round) so old mastered words get spot-checked.
 */
export function selectNextRefresherCard(
  pool: StudyCard[],
  progressMap: Record<string, CardProgress>,
  seenThisSession: string[],
): StudyCard | null {
  const seenSet = new Set(seenThisSession);
  const mastered: Array<{ card: StudyCard; lastMs: number }> = [];

  for (const card of pool) {
    const p = progressMap[card.cardKey];
    if (!p || !isMastered(p)) continue;
    mastered.push({
      card,
      lastMs: new Date(p.lastReviewedAt).getTime(),
    });
  }

  if (mastered.length === 0) return null;
  mastered.sort((a, b) => a.lastMs - b.lastMs);

  const fresh = mastered.find((m) => !seenSet.has(m.card.cardKey));
  return fresh?.card ?? mastered[0].card;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}
