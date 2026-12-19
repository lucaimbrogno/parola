import { NextResponse } from "next/server";
import { resolveUserContext } from "@/lib/auth";
import { getExcludedKeys, setWordExcluded } from "@/lib/vocab-repo";

export async function POST(request: Request) {
  const ctx = await resolveUserContext();
  if (!ctx.ok) return ctx.response;

  const body = (await request.json().catch(() => null)) as {
    cardKey?: unknown;
  } | null;
  if (!body || typeof body.cardKey !== "string" || !body.cardKey.trim()) {
    return NextResponse.json({ error: "cardKey is required" }, { status: 400 });
  }

  await setWordExcluded(ctx.userId, body.cardKey.trim(), true);
  const excludedKeys = await getExcludedKeys(ctx.userId);
  return NextResponse.json({ excludedKeys });
}

export async function DELETE(request: Request) {
  const ctx = await resolveUserContext();
  if (!ctx.ok) return ctx.response;

  const url = new URL(request.url);
  const cardKey = url.searchParams.get("cardKey")?.trim() ?? "";
  if (!cardKey) {
    return NextResponse.json({ error: "cardKey is required" }, { status: 400 });
  }

  await setWordExcluded(ctx.userId, cardKey, false);
  const excludedKeys = await getExcludedKeys(ctx.userId);
  return NextResponse.json({ excludedKeys });
}
