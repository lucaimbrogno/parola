import { NextResponse } from "next/server";
import { resolveUserContext } from "@/lib/auth";
import {
  computeUserStats,
  getAllProgress,
  getCustomLists,
  getExcludedKeys,
  getUserPreferences,
} from "@/lib/vocab-repo";
import type { AppStatePayload } from "@/lib/types";

export async function GET() {
  const ctx = await resolveUserContext();
  if (!ctx.ok) return ctx.response;

  const [preferences, lists, progress, excludedKeys, stats] = await Promise.all([
    getUserPreferences(ctx.userId),
    getCustomLists(ctx.userId),
    getAllProgress(ctx.userId),
    getExcludedKeys(ctx.userId),
    computeUserStats(ctx.userId),
  ]);

  const payload: AppStatePayload = {
    authEnabled: ctx.authEnabled,
    user: ctx.user,
    preferences,
    lists,
    progress,
    excludedKeys,
    stats,
  };
  return NextResponse.json(payload);
}
