import { NextResponse } from "next/server";
import { resolveUserContext } from "@/lib/auth";
import { deleteCustomList, updateCustomList } from "@/lib/vocab-repo";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ listId: string }> },
) {
  const ctx = await resolveUserContext();
  if (!ctx.ok) return ctx.response;

  const { listId } = await context.params;
  const body = (await request.json().catch(() => null)) as {
    name?: unknown;
    description?: unknown;
    isActive?: unknown;
  } | null;
  if (!body) {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const ok = await updateCustomList(ctx.userId, listId, {
    name: typeof body.name === "string" ? body.name : undefined,
    description:
      typeof body.description === "string" ? body.description : undefined,
    isActive: typeof body.isActive === "boolean" ? body.isActive : undefined,
  });
  if (!ok) {
    return NextResponse.json({ error: "List not found" }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ listId: string }> },
) {
  const ctx = await resolveUserContext();
  if (!ctx.ok) return ctx.response;

  const { listId } = await context.params;
  const ok = await deleteCustomList(ctx.userId, listId);
  if (!ok) {
    return NextResponse.json({ error: "List not found" }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
