import { NextResponse } from "next/server";
import { resolveUserContext } from "@/lib/auth";
import { CEFR_LEVELS, type CefrLevel, type Rating } from "@/lib/types";
import { recordReview } from "@/lib/vocab-repo";

export async function POST(request: Request) {
  const ctx = await resolveUserContext();
  if (!ctx.ok) return ctx.response;

  const body = (await request.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;
  if (!body || typeof body.cardKey !== "string" || !body.cardKey.trim()) {
    return NextResponse.json({ error: "cardKey is required" }, { status: 400 });
  }

  const ratingNum = Number(body.rating);
  if (![1, 2, 3, 4, 5].includes(ratingNum)) {
    return NextResponse.json(
      { error: "rating must be an integer from 1 to 5" },
      { status: 400 },
    );
  }

  const source = body.source === "custom" ? "custom" : "wordbank";
  const cefrLevel =
    typeof body.cefrLevel === "string" &&
    (CEFR_LEVELS as string[]).includes(body.cefrLevel)
      ? (body.cefrLevel as CefrLevel)
      : null;
  const direction = body.direction === "it-en" ? "it-en" : "en-it";
  const mode = body.mode === "quick" ? "quick" : "srs";

  const result = await recordReview(ctx.userId, {
    cardKey: body.cardKey.trim(),
    source,
    cefrLevel,
    rating: ratingNum as Rating,
    direction,
    mode,
  });

  return NextResponse.json(result);
}
