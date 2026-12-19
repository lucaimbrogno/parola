import { NextResponse } from "next/server";
import { isSupabaseAuthEnabled } from "./supabase/config";
import { type AuthUser, getCurrentUser } from "./supabase/server";

export const LOCAL_USER_ID = "local";

export async function resolveUserContext(): Promise<
  | { ok: true; userId: string; user: AuthUser | null; authEnabled: boolean }
  | { ok: false; response: NextResponse }
> {
  const authEnabled = isSupabaseAuthEnabled();
  if (!authEnabled) {
    return { ok: true, userId: LOCAL_USER_ID, user: null, authEnabled: false };
  }

  const user = await getCurrentUser();
  if (!user) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Please sign in to sync your vocabulary progress." },
        { status: 401 },
      ),
    };
  }

  return { ok: true, userId: user.id, user, authEnabled: true };
}
