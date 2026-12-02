"use server";
import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { appointmentSchema, closeReferralSchema, followUpSchema } from "@/lib/domain/schemas";
import { friendlyError, type ActionResult } from "@/lib/errors";
import type { Database } from "@/lib/supabase/database.types";

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const done = (id: string, message: string): ActionResult => {
  revalidatePath(`/referrals/${id}`);
  revalidatePath("/referrals");
  return { ok: true, message };
};

export async function updateReferralAction(_prev: unknown, fd: FormData): Promise<ActionResult> {
  await requirePermission("referrals.manage");
  const id = str(fd, "referral_id");
  const supabase = await createClient();
  const { error } = await supabase.rpc("update_referral", {
    p_referral_id: id,
    p_provider_id: str(fd, "provider_id"),
    p_priority: str(fd, "priority") as Database["public"]["Enums"]["referral_priority"],
    p_due_by: str(fd, "due_by") || undefined,
  });
  if (error) return { ok: false, error: friendlyError(error) };
  return done(id, "Referido actualizado.");
}

export async function logFollowUpAction(_prev: unknown, fd: FormData): Promise<ActionResult> {
  await requirePermission("referrals.manage");
  const parsed = followUpSchema.safeParse({ referral_id: str(fd, "referral_id"), method: str(fd, "method"), outcome: str(fd, "outcome"), notes: str(fd, "notes") });
  if (!parsed.success) return { ok: false, error: "Seleccione método y resultado del contacto." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("log_follow_up_attempt", {
    p_referral_id: parsed.data.referral_id,
    p_method: parsed.data.method,
    p_outcome: parsed.data.outcome,
    p_notes: parsed.data.notes,
  });
  if (error) return { ok: false, error: friendlyError(error) };
  return done(parsed.data.referral_id, "Intento de contacto registrado.");
}

export async function scheduleAppointmentAction(_prev: unknown, fd: FormData): Promise<ActionResult> {
  await requirePermission("referrals.manage");
  const parsed = appointmentSchema.safeParse({
    referral_id: str(fd, "referral_id"),
    provider_id: str(fd, "provider_id"),
    scheduled_for: str(fd, "scheduled_for"),
    transport_arranged: fd.get("transport_arranged") === "on",
    notes: str(fd, "notes"),
  });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Revise el formulario." };
  // La fecha local (Puerto Rico, UTC-4 sin horario de verano) se convierte a ISO.
  const iso = new Date(`${parsed.data.scheduled_for}:00-04:00`).toISOString();
  const supabase = await createClient();
  const { error } = await supabase.rpc("schedule_appointment", {
    p_referral_id: parsed.data.referral_id,
    p_scheduled_for: iso,
    p_provider_id: parsed.data.provider_id,
    p_transport_arranged: parsed.data.transport_arranged,
    p_notes: parsed.data.notes,
  });
  if (error) return { ok: false, error: friendlyError(error) };
  return done(parsed.data.referral_id, "Cita programada. Se creó un recordatorio (sin información clínica).");
}

export async function updateAppointmentAction(_prev: unknown, fd: FormData): Promise<ActionResult> {
  await requirePermission("referrals.manage");
  const supabase = await createClient();
  const { error } = await supabase.rpc("update_appointment_status", {
    p_appointment_id: str(fd, "appointment_id"),
    p_status: str(fd, "status") as Database["public"]["Enums"]["appointment_status"],
    p_notes: str(fd, "notes") || undefined,
  });
  if (error) return { ok: false, error: friendlyError(error) };
  return done(str(fd, "referral_id"), "Cita actualizada.");
}

export async function completeReferralAction(_prev: unknown, fd: FormData): Promise<ActionResult> {
  await requirePermission("referrals.manage");
  const id = str(fd, "referral_id");
  const supabase = await createClient();
  const { error } = await supabase.rpc("complete_referral", { p_referral_id: id, p_outcome_notes: str(fd, "outcome_notes") || undefined });
  if (error) return { ok: false, error: friendlyError(error) };
  return done(id, "Evaluación especializada confirmada. Caso cerrado.");
}

export async function closeReferralAction(_prev: unknown, fd: FormData): Promise<ActionResult> {
  await requirePermission("referrals.manage");
  const parsed = closeReferralSchema.safeParse({ referral_id: str(fd, "referral_id"), status: str(fd, "status"), justification: str(fd, "justification") });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Revise el formulario." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("close_referral", { p_referral_id: parsed.data.referral_id, p_status: parsed.data.status, p_justification: parsed.data.justification });
  if (error) return { ok: false, error: friendlyError(error) };
  return done(parsed.data.referral_id, "Caso cerrado con justificación. El historial se conserva.");
}
