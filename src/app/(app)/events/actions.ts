"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { eventSchema } from "@/lib/domain/schemas";
import { friendlyError, type ActionResult } from "@/lib/errors";
import type { Database } from "@/lib/supabase/database.types";

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

export async function createEvent(_prev: unknown, fd: FormData): Promise<ActionResult> {
  const ctx = await requirePermission("events.manage");
  const parsed = eventSchema.safeParse({ name: str(fd, "name"), location_id: str(fd, "location_id"), event_date: str(fd, "event_date"), notes: str(fd, "notes") });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Revise el formulario." };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("screening_events")
    .insert({ ...parsed.data, notes: parsed.data.notes ?? null, organization_id: ctx.active.organization_id, created_by: ctx.userId })
    .select("id")
    .single();
  if (error || !data) return { ok: false, error: friendlyError(error) };
  redirect(`/events/${data.id}`);
}

export async function assignPatient(_prev: unknown, fd: FormData): Promise<ActionResult> {
  const ctx = await requirePermission("events.manage");
  const eventId = str(fd, "event_id");
  const supabase = await createClient();
  const { error } = await supabase.from("screening_assignments").insert({
    organization_id: ctx.active.organization_id,
    screening_event_id: eventId,
    patient_id: str(fd, "patient_id"),
    technician_id: str(fd, "technician_id") || null,
    created_by: ctx.userId,
  });
  if (error) return { ok: false, error: error.code === "23505" ? "El paciente ya está asignado a esta jornada." : friendlyError(error) };
  revalidatePath(`/events/${eventId}`);
  return { ok: true, message: "Paciente agregado a la jornada." };
}

export async function updateAssignment(_prev: unknown, fd: FormData): Promise<ActionResult> {
  await requirePermission("events.manage");
  const supabase = await createClient();
  const status = str(fd, "status") as Database["public"]["Enums"]["assignment_status"];
  const { error } = await supabase
    .from("screening_assignments")
    .update({ technician_id: str(fd, "technician_id") || null, status })
    .eq("id", str(fd, "assignment_id"));
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath(`/events/${str(fd, "event_id")}`);
  return { ok: true, message: "Asignación actualizada." };
}

export async function updateEventStatus(_prev: unknown, fd: FormData): Promise<ActionResult> {
  await requirePermission("events.manage");
  const supabase = await createClient();
  const { error } = await supabase
    .from("screening_events")
    .update({ status: str(fd, "status") as Database["public"]["Enums"]["event_status"] })
    .eq("id", str(fd, "event_id"));
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath(`/events/${str(fd, "event_id")}`);
  return { ok: true, message: "Estado de la jornada actualizado." };
}
