import { NextResponse } from "next/server";
import { resolveUserContext } from "@/lib/auth";
import { saveUserPreferences } from "@/lib/vocab-repo";

export async function PUT(request: Request) {
  const ctx = await resolveUserContext();
  if (!ctx.ok) return ctx.response;

  const body = (await request.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const preferences = await saveUserPreferences(ctx.userId, {
    selectedLevels: Array.isArray(body.selectedLevels)
      ? (body.selectedLevels as never)
      : undefined,
    direction:
      body.direction === "en-it" || body.direction === "it-en"
        ? body.direction
        : undefined,
    sessionSize:
      typeof body.sessionSize === "number" ? body.sessionSize : undefined,
    autoAudio: typeof body.autoAudio === "boolean" ? body.autoAudio : undefined,
    maxIntervalDays:
      typeof body.maxIntervalDays === "number"
        ? body.maxIntervalDays
        : undefined,
  });

  return NextResponse.json({ preferences });
}
