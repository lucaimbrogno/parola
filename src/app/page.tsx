import { redirect } from "next/navigation";
import { ParolaApp } from "@/components/ParolaApp";
import { isSupabaseAuthEnabled } from "@/lib/supabase/config";
import { getCurrentUser } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  if (isSupabaseAuthEnabled()) {
    const user = await getCurrentUser();
    if (!user) {
      redirect("/login");
    }
  }

  return <ParolaApp />;
}
