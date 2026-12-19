import { NextResponse } from "next/server";
import { resolveUserContext } from "@/lib/auth";
import { createCustomList, getCustomLists } from "@/lib/vocab-repo";

export async function GET() {
  const ctx = await resolveUserContext();
  if (!ctx.ok) return ctx.response;

  const lists = await getCustomLists(ctx.userId);
  return NextResponse.json({ lists });
}

export async function POST(request: Request) {
  const ctx = await resolveUserContext();
  if (!ctx.ok) return ctx.response;

  const body = (await request.json().catch(() => null)) as {
    name?: unknown;
    description?: unknown;
  } | null;
  if (!body || typeof body.name !== "string" || !body.name.trim()) {
    return NextResponse.json({ error: "List name is required" }, { status: 400 });
  }

  const list = await createCustomList(
    ctx.userId,
    body.name,
    typeof body.description === "string" ? body.description : "",
  );
  return NextResponse.json({ list }, { status: 201 });
}
