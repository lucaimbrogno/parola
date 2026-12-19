import crypto from "node:crypto";
import { sql } from "./db";
import {
  computeNextProgress,
  isMastered,
  isProblemWord,
  predictRetentionIn14Days,
} from "./srs";
import {
  CEFR_LEVELS,
  type CardProgress,
  type CefrLevel,
  type CustomWord,
  type CustomWordList,
  type DailyActivity,
  type PracticeDirection,
  type Rating,
  type UserPreferences,
  type VocabStats,
} from "./types";

const DEFAULT_PREFS: UserPreferences = {
  selectedLevels: ["A1", "A2"],
  direction: "en-it",
  sessionSize: 20,
  autoAudio: false,
  maxIntervalDays: 90,
};

function validLevel(v: unknown): v is CefrLevel {
  return typeof v === "string" && (CEFR_LEVELS as string[]).includes(v);
}

export async function getUserPreferences(
  userId: string,
): Promise<UserPreferences> {
  const rows = await sql<{
    selected_levels: unknown;
    direction: string;
    session_size: number;
    auto_audio: boolean;
    max_interval_days: number;
  }>(
    `select selected_levels, direction, session_size, auto_audio, max_interval_days
     from user_preferences where user_id = $1`,
    [userId],
  );
  if (rows.length === 0) return { ...DEFAULT_PREFS };
  const r = rows[0];
  const rawLevels = Array.isArray(r.selected_levels)
    ? r.selected_levels.filter(validLevel)
    : DEFAULT_PREFS.selectedLevels;

  const rawMax = Number(r.max_interval_days);
  const maxIntervalDays = Number.isFinite(rawMax)
    ? Math.min(3650, Math.max(0, Math.round(rawMax)))
    : 90;

  return {
    selectedLevels: rawLevels.length > 0 ? rawLevels : ["A1"],
    direction: r.direction === "it-en" ? "it-en" : "en-it",
    sessionSize: Math.min(100, Math.max(5, Number(r.session_size) || 20)),
    autoAudio: Boolean(r.auto_audio),
    maxIntervalDays,
  };
}

export async function saveUserPreferences(
  userId: string,
  patch: Partial<UserPreferences>,
): Promise<UserPreferences> {
  const current = await getUserPreferences(userId);
  const next: UserPreferences = {
    selectedLevels: patch.selectedLevels
      ? patch.selectedLevels.filter(validLevel)
      : current.selectedLevels,
    direction:
      patch.direction === "it-en" || patch.direction === "en-it"
        ? patch.direction
        : current.direction,
    sessionSize:
      typeof patch.sessionSize === "number"
        ? Math.min(100, Math.max(5, Math.round(patch.sessionSize)))
        : current.sessionSize,
    autoAudio:
      typeof patch.autoAudio === "boolean"
        ? patch.autoAudio
        : current.autoAudio,
    maxIntervalDays:
      typeof patch.maxIntervalDays === "number"
        ? Math.min(3650, Math.max(0, Math.round(patch.maxIntervalDays)))
        : current.maxIntervalDays,
  };

  await sql(
    `insert into user_preferences (user_id, selected_levels, direction, session_size, auto_audio, max_interval_days, updated_at)
     values ($1, $2::jsonb, $3, $4, $5, $6, now())
     on conflict (user_id) do update set
       selected_levels = excluded.selected_levels,
       direction = excluded.direction,
       session_size = excluded.session_size,
       auto_audio = excluded.auto_audio,
       max_interval_days = excluded.max_interval_days,
       updated_at = now()`,
    [
      userId,
      JSON.stringify(next.selectedLevels),
      next.direction,
      next.sessionSize,
      next.autoAudio,
      next.maxIntervalDays,
    ],
  );
  return next;
}

export async function getCustomLists(userId: string): Promise<CustomWordList[]> {
  const listRows = await sql<{
    id: string;
    name: string;
    description: string;
    is_active: boolean;
    created_at: string;
    updated_at: string;
  }>(
    `select id, name, description, is_active, created_at, updated_at
     from word_lists where user_id = $1 order by created_at desc`,
    [userId],
  );

  const wordRows = await sql<{
    id: string;
    list_id: string;
    word: string;
    translation: string;
    pos: string;
    gender: string | null;
    example_it: string;
    example_en: string;
    notes: string;
    created_at: string;
  }>(
    `select id, list_id, word, translation, pos, gender, example_it, example_en, notes, created_at
     from custom_words where user_id = $1 order by created_at desc`,
    [userId],
  );

  const byList = new Map<string, CustomWord[]>();
  for (const w of wordRows) {
    const arr = byList.get(w.list_id) ?? [];
    arr.push({
      id: w.id,
      listId: w.list_id,
      word: w.word,
      translation: w.translation,
      pos: w.pos || "other",
      gender: w.gender === "m" || w.gender === "f" ? w.gender : null,
      exampleIt: w.example_it || "",
      exampleEn: w.example_en || "",
      notes: w.notes || "",
      createdAt: new Date(w.created_at).toISOString(),
    });
    byList.set(w.list_id, arr);
  }

  return listRows.map((l) => ({
    id: l.id,
    name: l.name,
    description: l.description || "",
    isActive: Boolean(l.is_active),
    createdAt: new Date(l.created_at).toISOString(),
    updatedAt: new Date(l.updated_at).toISOString(),
    words: byList.get(l.id) ?? [],
  }));
}

export async function createCustomList(
  userId: string,
  name: string,
  description = "",
): Promise<CustomWordList> {
  const id = `list-${crypto.randomUUID().slice(0, 12)}`;
  const now = new Date().toISOString();
  await sql(
    `insert into word_lists (id, user_id, name, description, is_active, created_at, updated_at)
     values ($1, $2, $3, $4, true, $5, $5)`,
    [id, userId, name.trim().slice(0, 80), description.trim().slice(0, 240), now],
  );
  return {
    id,
    name: name.trim().slice(0, 80),
    description: description.trim().slice(0, 240),
    isActive: true,
    createdAt: now,
    updatedAt: now,
    words: [],
  };
}

export async function updateCustomList(
  userId: string,
  listId: string,
  patch: { name?: string; description?: string; isActive?: boolean },
): Promise<boolean> {
  const existing = await sql<{
    name: string;
    description: string;
    is_active: boolean;
  }>(
    `select name, description, is_active from word_lists where id = $1 and user_id = $2`,
    [listId, userId],
  );
  if (existing.length === 0) return false;

  const cur = existing[0];
  await sql(
    `update word_lists
     set name = $3, description = $4, is_active = $5, updated_at = now()
     where id = $1 and user_id = $2`,
    [
      listId,
      userId,
      patch.name !== undefined ? patch.name.trim().slice(0, 80) : cur.name,
      patch.description !== undefined
        ? patch.description.trim().slice(0, 240)
        : cur.description,
      patch.isActive !== undefined ? patch.isActive : cur.is_active,
    ],
  );
  return true;
}

export async function deleteCustomList(
  userId: string,
  listId: string,
): Promise<boolean> {
  const rows = await sql<{ id: string }>(
    `delete from word_lists where id = $1 and user_id = $2 returning id`,
    [listId, userId],
  );
  return rows.length > 0;
}

export async function addCustomWord(
  userId: string,
  listId: string,
  input: {
    word: string;
    translation: string;
    pos?: string;
    gender?: "m" | "f" | null;
    exampleIt?: string;
    exampleEn?: string;
    notes?: string;
  },
): Promise<CustomWord | null> {
  const ownerCheck = await sql<{ id: string }>(
    `select id from word_lists where id = $1 and user_id = $2`,
    [listId, userId],
  );
  if (ownerCheck.length === 0) return null;

  const id = crypto.randomUUID().slice(0, 12);
  const now = new Date().toISOString();
  const gender = input.gender === "m" || input.gender === "f" ? input.gender : null;
  await sql(
    `insert into custom_words (id, list_id, user_id, word, translation, pos, gender, example_it, example_en, notes, created_at)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
    [
      id,
      listId,
      userId,
      input.word.trim().slice(0, 120),
      input.translation.trim().slice(0, 240),
      (input.pos || "other").trim().slice(0, 32),
      gender,
      (input.exampleIt || "").trim().slice(0, 300),
      (input.exampleEn || "").trim().slice(0, 300),
      (input.notes || "").trim().slice(0, 300),
      now,
    ],
  );
  return {
    id,
    listId,
    word: input.word.trim().slice(0, 120),
    translation: input.translation.trim().slice(0, 240),
    pos: (input.pos || "other").trim().slice(0, 32),
    gender,
    exampleIt: (input.exampleIt || "").trim().slice(0, 300),
    exampleEn: (input.exampleEn || "").trim().slice(0, 300),
    notes: (input.notes || "").trim().slice(0, 300),
    createdAt: now,
  };
}

export async function bulkAddCustomWords(
  userId: string,
  listId: string,
  items: Array<{
    word: string;
    translation: string;
    pos?: string;
    gender?: "m" | "f" | null;
    exampleIt?: string;
    exampleEn?: string;
  }>,
): Promise<CustomWord[]> {
  const ownerCheck = await sql<{ id: string }>(
    `select id from word_lists where id = $1 and user_id = $2`,
    [listId, userId],
  );
  if (ownerCheck.length === 0) return [];

  const created: CustomWord[] = [];
  for (const item of items.slice(0, 500)) {
    const w = item.word.trim();
    const t = item.translation.trim();
    if (!w || !t) continue;
    const saved = await addCustomWord(userId, listId, item);
    if (saved) created.push(saved);
  }
  return created;
}

export async function updateCustomWord(
  userId: string,
  wordId: string,
  patch: {
    word?: string;
    translation?: string;
    pos?: string;
    gender?: "m" | "f" | null;
    exampleIt?: string;
    exampleEn?: string;
    notes?: string;
  },
): Promise<boolean> {
  const existing = await sql<{
    word: string;
    translation: string;
    pos: string;
    gender: string | null;
    example_it: string;
    example_en: string;
    notes: string;
  }>(
    `select word, translation, pos, gender, example_it, example_en, notes
     from custom_words where id = $1 and user_id = $2`,
    [wordId, userId],
  );
  if (existing.length === 0) return false;
  const cur = existing[0];
  await sql(
    `update custom_words
     set word = $3, translation = $4, pos = $5, gender = $6, example_it = $7, example_en = $8, notes = $9
     where id = $1 and user_id = $2`,
    [
      wordId,
      userId,
      patch.word !== undefined ? patch.word.trim().slice(0, 120) : cur.word,
      patch.translation !== undefined
        ? patch.translation.trim().slice(0, 240)
        : cur.translation,
      patch.pos !== undefined ? patch.pos.trim().slice(0, 32) : cur.pos,
      patch.gender !== undefined ? patch.gender : cur.gender,
      patch.exampleIt !== undefined
        ? patch.exampleIt.trim().slice(0, 300)
        : cur.example_it,
      patch.exampleEn !== undefined
        ? patch.exampleEn.trim().slice(0, 300)
        : cur.example_en,
      patch.notes !== undefined ? patch.notes.trim().slice(0, 300) : cur.notes,
    ],
  );
  return true;
}

export async function deleteCustomWord(
  userId: string,
  wordId: string,
): Promise<boolean> {
  const rows = await sql<{ id: string }>(
    `delete from custom_words where id = $1 and user_id = $2 returning id`,
    [wordId, userId],
  );
  if (rows.length > 0) {
    await sql(
      `delete from card_progress where user_id = $1 and card_key = $2`,
      [userId, `cw:${wordId}`],
    );
    return true;
  }
  return false;
}

export async function getAllProgress(
  userId: string,
): Promise<Record<string, CardProgress>> {
  const rows = await sql<{
    card_key: string;
    source: string;
    cefr_level: string | null;
    reps: number;
    lapses: number;
    streak: number;
    ease: number;
    interval_days: number;
    stability_days: number;
    last_rating: number;
    problem_score: number;
    due_at: string;
    last_reviewed_at: string;
  }>(
    `select card_key, source, cefr_level, reps, lapses, streak, ease,
            interval_days, stability_days, last_rating, problem_score,
            due_at, last_reviewed_at
     from card_progress where user_id = $1`,
    [userId],
  );

  const map: Record<string, CardProgress> = {};
  for (const r of rows) {
    map[r.card_key] = {
      cardKey: r.card_key,
      source: r.source === "custom" ? "custom" : "wordbank",
      cefrLevel: validLevel(r.cefr_level) ? r.cefr_level : null,
      reps: Number(r.reps),
      lapses: Number(r.lapses),
      streak: Number(r.streak),
      ease: Number(r.ease),
      intervalDays: Number(r.interval_days),
      stabilityDays: Number(r.stability_days),
      lastRating: Number(r.last_rating),
      problemScore: Number(r.problem_score),
      dueAt: new Date(r.due_at).toISOString(),
      lastReviewedAt: new Date(r.last_reviewed_at).toISOString(),
    };
  }
  return map;
}

export async function recordReview(
  userId: string,
  input: {
    cardKey: string;
    source: "wordbank" | "custom";
    cefrLevel: CefrLevel | null;
    rating: Rating;
    direction: PracticeDirection;
    mode: "srs" | "quick";
  },
): Promise<{ progress: CardProgress | null; stats: VocabStats }> {
  const logId = `rev-${crypto.randomUUID().slice(0, 12)}`;
  const now = new Date();

  await sql(
    `insert into review_logs (id, user_id, card_key, rating, direction, mode, reviewed_at)
     values ($1, $2, $3, $4, $5, $6, $7)`,
    [
      logId,
      userId,
      input.cardKey,
      input.rating,
      input.direction,
      input.mode,
      now.toISOString(),
    ],
  );

  let updatedProgress: CardProgress | null = null;
  if (input.mode === "srs") {
    const [prefs, existingRows] = await Promise.all([
      getUserPreferences(userId),
      sql<{
        card_key: string;
        source: string;
        cefr_level: string | null;
        reps: number;
        lapses: number;
        streak: number;
        ease: number;
        interval_days: number;
        stability_days: number;
        last_rating: number;
        problem_score: number;
        due_at: string;
        last_reviewed_at: string;
      }>(
        `select card_key, source, cefr_level, reps, lapses, streak, ease,
                interval_days, stability_days, last_rating, problem_score,
                due_at, last_reviewed_at
         from card_progress where user_id = $1 and card_key = $2`,
        [userId, input.cardKey],
      ),
    ]);

    const prev: CardProgress | null =
      existingRows.length > 0
        ? {
            cardKey: existingRows[0].card_key,
            source: existingRows[0].source === "custom" ? "custom" : "wordbank",
            cefrLevel: validLevel(existingRows[0].cefr_level)
              ? existingRows[0].cefr_level
              : null,
            reps: Number(existingRows[0].reps),
            lapses: Number(existingRows[0].lapses),
            streak: Number(existingRows[0].streak),
            ease: Number(existingRows[0].ease),
            intervalDays: Number(existingRows[0].interval_days),
            stabilityDays: Number(existingRows[0].stability_days),
            lastRating: Number(existingRows[0].last_rating),
            problemScore: Number(existingRows[0].problem_score),
            dueAt: new Date(existingRows[0].due_at).toISOString(),
            lastReviewedAt: new Date(existingRows[0].last_reviewed_at).toISOString(),
          }
        : null;

    updatedProgress = computeNextProgress({
      cardKey: input.cardKey,
      source: input.source,
      cefrLevel: input.cefrLevel,
      previous: prev,
      rating: input.rating,
      maxIntervalDays: prefs.maxIntervalDays,
      now,
    });

    await sql(
      `insert into card_progress (
         user_id, card_key, source, cefr_level, reps, lapses, streak, ease,
         interval_days, stability_days, last_rating, problem_score, due_at, last_reviewed_at
       ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
       on conflict (user_id, card_key) do update set
         source = excluded.source,
         cefr_level = excluded.cefr_level,
         reps = excluded.reps,
         lapses = excluded.lapses,
         streak = excluded.streak,
         ease = excluded.ease,
         interval_days = excluded.interval_days,
         stability_days = excluded.stability_days,
         last_rating = excluded.last_rating,
         problem_score = excluded.problem_score,
         due_at = excluded.due_at,
         last_reviewed_at = excluded.last_reviewed_at`,
      [
        userId,
        updatedProgress.cardKey,
        updatedProgress.source,
        updatedProgress.cefrLevel,
        updatedProgress.reps,
        updatedProgress.lapses,
        updatedProgress.streak,
        updatedProgress.ease,
        updatedProgress.intervalDays,
        updatedProgress.stabilityDays,
        updatedProgress.lastRating,
        updatedProgress.problemScore,
        updatedProgress.dueAt,
        updatedProgress.lastReviewedAt,
      ],
    );
  }

  const stats = await computeUserStats(userId);
  return { progress: updatedProgress, stats };
}

export async function getExcludedKeys(userId: string): Promise<string[]> {
  const rows = await sql<{ card_key: string }>(
    `select card_key from excluded_words where user_id = $1 order by created_at desc`,
    [userId],
  );
  return rows.map((r) => r.card_key);
}

export async function setWordExcluded(
  userId: string,
  cardKey: string,
  excluded: boolean,
): Promise<void> {
  if (excluded) {
    await sql(
      `insert into excluded_words (user_id, card_key) values ($1, $2) on conflict do nothing`,
      [userId, cardKey],
    );
  } else {
    await sql(
      `delete from excluded_words where user_id = $1 and card_key = $2`,
      [userId, cardKey],
    );
  }
}

export async function computeUserStats(userId: string): Promise<VocabStats> {
  const now = new Date();
  const [progressMap, logRows] = await Promise.all([
    getAllProgress(userId),
    sql<{ day: string; cnt: string }>(
      `select to_char(reviewed_at at time zone 'UTC', 'YYYY-MM-DD') as day, count(*)::text as cnt
       from review_logs
       where user_id = $1 and reviewed_at >= now() - interval '90 days'
       group by 1
       order by 1 desc`,
      [userId],
    ),
  ]);

  const levelMastery: VocabStats["levelMastery"] = {
    A1: { practiced: 0, mastered: 0, knowledge: 0 },
    A2: { practiced: 0, mastered: 0, knowledge: 0 },
    B1: { practiced: 0, mastered: 0, knowledge: 0 },
    B2: { practiced: 0, mastered: 0, knowledge: 0 },
    C1: { practiced: 0, mastered: 0, knowledge: 0 },
    C2: { practiced: 0, mastered: 0, knowledge: 0 },
  };

  let knowledgeScore = 0;
  let totalPracticed = 0;
  let masteredCount = 0;
  let learningCount = 0;
  let problemCount = 0;

  for (const prog of Object.values(progressMap)) {
    totalPracticed += 1;
    const ret = predictRetentionIn14Days(prog, now);
    knowledgeScore += ret;

    const mastered = isMastered(prog);
    if (mastered) masteredCount += 1;
    else learningCount += 1;

    if (isProblemWord(prog)) problemCount += 1;

    if (prog.cefrLevel && levelMastery[prog.cefrLevel]) {
      levelMastery[prog.cefrLevel].practiced += 1;
      if (mastered) levelMastery[prog.cefrLevel].mastered += 1;
      levelMastery[prog.cefrLevel].knowledge += ret;
    }
  }

  for (const lvl of CEFR_LEVELS) {
    levelMastery[lvl].knowledge = Math.round(levelMastery[lvl].knowledge * 10) / 10;
  }

  const byDay = new Map<string, number>();
  for (const row of logRows) {
    byDay.set(row.day, Number(row.cnt) || 0);
  }

  const utcDateStr = (offsetDays: number): string => {
    const d = new Date(now.getTime() - offsetDays * 24 * 60 * 60 * 1000);
    return d.toISOString().slice(0, 10);
  };

  const todayKey = utcDateStr(0);
  const todayReviews = byDay.get(todayKey) ?? 0;

  // Daily streak: consecutive UTC days with at least 1 review (starting today or yesterday)
  let dailyStreak = 0;
  let startOffset = todayReviews > 0 ? 0 : 1;
  while (startOffset < 90 && (byDay.get(utcDateStr(startOffset)) ?? 0) > 0) {
    dailyStreak += 1;
    startOffset += 1;
  }

  const last7Days: DailyActivity[] = [];
  for (let i = 6; i >= 0; i--) {
    const date = utcDateStr(i);
    last7Days.push({ date, reviews: byDay.get(date) ?? 0 });
  }

  return {
    knowledgeScore: Math.round(knowledgeScore * 10) / 10,
    todayReviews,
    dailyStreak,
    totalPracticed,
    masteredCount,
    learningCount,
    problemCount,
    levelMastery,
    last7Days,
  };
}
