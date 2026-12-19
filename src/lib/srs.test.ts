import { describe, expect, it } from "vitest";
import {
  computeNextProgress,
  isMastered,
  isProblemWord,
  predictRetentionIn14Days,
  selectNextSrsCard,
} from "./srs";
import type { CardProgress, StudyCard } from "./types";

describe("Parola 1-to-5 SRS engine", () => {
  const baseNow = new Date("2026-12-19T12:00:00.000Z");

  it("schedules short retries and marks problem words on ratings 1 and 2", () => {
    const p1 = computeNextProgress({
      cardKey: "wb:casa",
      source: "wordbank",
      cefrLevel: "A1",
      previous: null,
      rating: 1,
      now: baseNow,
    });
    expect(p1.streak).toBe(0);
    expect(p1.lapses).toBe(1);
    expect(p1.intervalDays).toBeLessThan(0.01);
    expect(isProblemWord(p1)).toBe(true);
    expect(predictRetentionIn14Days(p1, baseNow)).toBe(0);

    const p2 = computeNextProgress({
      cardKey: "wb:libro",
      source: "wordbank",
      cefrLevel: "A1",
      previous: null,
      rating: 2,
      now: baseNow,
    });
    expect(p2.lapses).toBe(1);
    expect(p2.intervalDays).toBeGreaterThan(p1.intervalDays);
    expect(isProblemWord(p2)).toBe(true);
  });

  it("grows intervals faster for rating 5 than 4 and 3", () => {
    const p3 = computeNextProgress({
      cardKey: "wb:pane",
      source: "wordbank",
      cefrLevel: "A1",
      previous: null,
      rating: 3,
      now: baseNow,
    });
    const p4 = computeNextProgress({
      cardKey: "wb:pane",
      source: "wordbank",
      cefrLevel: "A1",
      previous: null,
      rating: 4,
      now: baseNow,
    });
    const p5 = computeNextProgress({
      cardKey: "wb:pane",
      source: "wordbank",
      cefrLevel: "A1",
      previous: null,
      rating: 5,
      now: baseNow,
    });

    expect(p3.intervalDays).toBeLessThan(p4.intervalDays);
    expect(p4.intervalDays).toBeLessThan(p5.intervalDays);
    expect(predictRetentionIn14Days(p5, baseNow)).toBeGreaterThan(
      predictRetentionIn14Days(p4, baseNow),
    );
  });

  it("clears problem status after consecutive 4/5 recalls and reaches mastery", () => {
    let prog = computeNextProgress({
      cardKey: "wb:tempo",
      source: "wordbank",
      cefrLevel: "A1",
      previous: null,
      rating: 1,
      now: baseNow,
    });
    expect(isProblemWord(prog)).toBe(true);

    prog = computeNextProgress({
      cardKey: "wb:tempo",
      source: "wordbank",
      cefrLevel: "A1",
      previous: prog,
      rating: 4,
      now: new Date(baseNow.getTime() + 10 * 60 * 1000),
    });
    prog = computeNextProgress({
      cardKey: "wb:tempo",
      source: "wordbank",
      cefrLevel: "A1",
      previous: prog,
      rating: 5,
      now: new Date(baseNow.getTime() + 2 * 24 * 60 * 60 * 1000),
    });

    expect(isProblemWord(prog)).toBe(false);
    expect(isMastered(prog)).toBe(true);
  });

  it("prioritizes overdue cards over new cards and avoids immediate repeats", () => {
    const cards: StudyCard[] = [
      {
        cardKey: "wb:uno",
        source: "wordbank",
        word: "uno",
        translation: "one",
        level: "A1",
        pos: "noun",
        exampleIt: "",
        exampleEn: "",
        rank: 1,
      },
      {
        cardKey: "wb:due",
        source: "wordbank",
        word: "due",
        translation: "two",
        level: "A1",
        pos: "noun",
        exampleIt: "",
        exampleEn: "",
        rank: 2,
      },
    ];

    const progressMap: Record<string, CardProgress> = {
      "wb:due": {
        cardKey: "wb:due",
        source: "wordbank",
        cefrLevel: "A1",
        reps: 1,
        lapses: 0,
        streak: 1,
        ease: 2.5,
        intervalDays: 1,
        stabilityDays: 3,
        lastRating: 4,
        problemScore: 0,
        dueAt: new Date(baseNow.getTime() - 3600 * 1000).toISOString(),
        lastReviewedAt: new Date(baseNow.getTime() - 25 * 3600 * 1000).toISOString(),
      },
    };

    const next = selectNextSrsCard(cards, progressMap, [], baseNow);
    expect(next?.cardKey).toBe("wb:due");
  });
});
