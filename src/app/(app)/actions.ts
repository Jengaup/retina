"use server";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { requireSession, ORG_COOKIE } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

export async function switchOrganization(orgId: string) {
  const ctx = await requireSession();
  if (!ctx.memberships.some((m) => m.organization_id === orgId)) return;
  (await cookies()).set(ORG_COOKIE, orgId, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/" });
  revalidatePath("/", "layout");
}

export async function markNotificationRead(id: string) {
  const ctx = await requireSession();
  const supabase = await createClient();
  await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", id).eq("recipient_user_id", ctx.userId);
  revalidatePath("/notifications");
}
