"use server";
import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth/session";
import { dispatchQueuedNotifications } from "@/lib/notifications/dispatcher";
import type { ActionResult } from "@/lib/errors";

export async function dispatchNotificationsAction(): Promise<ActionResult> {
  const ctx = await requirePermission("referrals.manage");
  const res = await dispatchQueuedNotifications(ctx.active.organization_id);
  revalidatePath("/notifications");
  return { ok: true, message: `Procesados: ${res.processed} (simulados). Bloqueados: ${res.blocked}.` };
}
