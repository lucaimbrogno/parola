import { NextResponse } from "next/server";
import { resolveUserContext } from "@/lib/auth";
import { deleteCustomWord, updateCustomWord } from "@/lib/vocab-repo";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ wordId: string }> },
) {
  const ctx = await resolveUserContext();
  if (!ctx.ok) return ctx.response;

  const { wordId } = await context.params;
  const body = (await request.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;
  if (!body) {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const ok = await updateCustomWord(ctx.userId, wordId, {
    word: typeof body.word === "string" ? body.word : undefined,
    translation:
      typeof body.translation === "string" ? body.translation : undefined,
    pos: typeof body.pos === "string" ? body.pos : undefined,
    gender:
      body.gender === "m" || body.gender === "f" || body.gender === null
        ? (body.gender as "m" | "f" | null)
        : undefined,
    exampleIt: typeof body.exampleIt === "string" ? body.exampleIt : undefined,
    exampleEn: typeof body.exampleEn === "string" ? body.exampleEn : undefined,
    notes: typeof body.notes === "string" ? body.notes : undefined,
  });

  if (!ok) {
    return NextResponse.json({ error: "Word not found" }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ wordId: string }> },
) {
  const ctx = await resolveUserContext();
  if (!ctx.ok) return ctx.response;

  const { wordId } = await context.params;
  const ok = await deleteCustomWord(ctx.userId, wordId);
  if (!ok) {
    return NextResponse.json({ error: "Word not found" }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
