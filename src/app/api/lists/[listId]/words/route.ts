import { NextResponse } from "next/server";
import { resolveUserContext } from "@/lib/auth";
import { addCustomWord, bulkAddCustomWords } from "@/lib/vocab-repo";

export async function POST(
  request: Request,
  context: { params: Promise<{ listId: string }> },
) {
  const ctx = await resolveUserContext();
  if (!ctx.ok) return ctx.response;

  const { listId } = await context.params;
  const body = (await request.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;
  if (!body) {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  // Bulk import support
  if (Array.isArray(body.items)) {
    const cleaned = body.items
      .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === "object"))
      .map((x) => ({
        word: typeof x.word === "string" ? x.word : "",
        translation: typeof x.translation === "string" ? x.translation : "",
        pos: typeof x.pos === "string" ? x.pos : "other",
        gender: x.gender === "m" || x.gender === "f" ? (x.gender as "m" | "f") : null,
        exampleIt: typeof x.exampleIt === "string" ? x.exampleIt : "",
        exampleEn: typeof x.exampleEn === "string" ? x.exampleEn : "",
      }))
      .filter((x) => x.word.trim() && x.translation.trim());

    if (cleaned.length === 0) {
      return NextResponse.json(
        { error: "No valid word pairs found" },
        { status: 400 },
      );
    }

    const words = await bulkAddCustomWords(ctx.userId, listId, cleaned);
    return NextResponse.json({ words, count: words.length }, { status: 201 });
  }

  if (
    typeof body.word !== "string" ||
    !body.word.trim() ||
    typeof body.translation !== "string" ||
    !body.translation.trim()
  ) {
    return NextResponse.json(
      { error: "Both word and translation are required" },
      { status: 400 },
    );
  }

  const word = await addCustomWord(ctx.userId, listId, {
    word: body.word,
    translation: body.translation,
    pos: typeof body.pos === "string" ? body.pos : "other",
    gender:
      body.gender === "m" || body.gender === "f"
        ? (body.gender as "m" | "f")
        : null,
    exampleIt: typeof body.exampleIt === "string" ? body.exampleIt : "",
    exampleEn: typeof body.exampleEn === "string" ? body.exampleEn : "",
    notes: typeof body.notes === "string" ? body.notes : "",
  });

  if (!word) {
    return NextResponse.json({ error: "List not found" }, { status: 404 });
  }

  return NextResponse.json({ word }, { status: 201 });
}
