"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/domain/permissions";
import { consentSchema, CONSENT_DOCUMENT_VERSION, patientSchema, type PatientInput, type ConsentInput } from "@/lib/domain/schemas";
import { friendlyError, type ActionResult } from "@/lib/errors";

export interface DuplicateCandidate {
  patient_id: string;
  first_name: string;
  last_name: string;
  date_of_birth: string;
  medical_record_number: string | null;
  phone_last4: string | null;
  municipality: string;
  score: number;
  reasons: string[];
}

export async function checkDuplicates(input: PatientInput, excludeId?: string): Promise<ActionResult<DuplicateCandidate[]>> {
  const ctx = await requireSession();
  if (!can(ctx.active.role, "patients.create")) return { ok: false, error: "No tiene permiso para registrar pacientes." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("find_possible_duplicates", {
    p_organization_id: ctx.active.organization_id,
    p_first_name: input.first_name ?? "",
    p_last_name: input.last_name ?? "",
    p_date_of_birth: input.date_of_birth || undefined,
    p_phone: input.phone || undefined,
    p_medical_record_number: input.medical_record_number || undefined,
    p_exclude_patient_id: excludeId,
  });
  if (error) return { ok: false, error: friendlyError(error) };
  return { ok: true, data: (data ?? []) as DuplicateCandidate[] };
}

function toRow(v: ReturnType<typeof patientSchema.parse>) {
  return {
    first_name: v.first_name,
    last_name: v.last_name,
    date_of_birth: v.date_of_birth,
    medical_record_number: v.medical_record_number ?? null,
    sex: v.sex ?? null,
    phone: v.phone ?? null,
    preferred_contact_method: v.preferred_contact_method,
    municipality: v.municipality,
    preferred_language: v.preferred_language,
    primary_location_id: v.primary_location_id ?? null,
    diabetes_confirmed: v.diabetes_confirmed,
    last_retinal_exam_date: v.last_retinal_exam_date ?? null,
    needs_transport: v.needs_transport,
  };
}

export async function createPatient(input: PatientInput, duplicatesReviewed: boolean): Promise<ActionResult<{ id: string }>> {
  const ctx = await requireSession();
  if (!can(ctx.active.role, "patients.create")) return { ok: false, error: "No tiene permiso para registrar pacientes." };
  const parsed = patientSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Revise los campos marcados.", fieldErrors: parsed.error.flatten().fieldErrors as Record<string, string[]> };

  const supabase = await createClient();
  if (!duplicatesReviewed) {
    const dup = await checkDuplicates(input);
    if (dup.ok && dup.data && dup.data.length > 0) {
      return { ok: false, error: "Hay posibles duplicados. Revíselos antes de crear el paciente." };
    }
  }
  const v = parsed.data;
  const { data, error } = await supabase
    .from("patients")
    .insert({ ...toRow(v), organization_id: ctx.active.organization_id, created_by: ctx.userId })
    .select("id")
    .single();
  if (error || !data) return { ok: false, error: friendlyError(error) };

  if (v.contact_full_name) {
    await supabase.from("patient_contacts").insert({
      organization_id: ctx.active.organization_id,
      patient_id: data.id,
      full_name: v.contact_full_name,
      relationship: v.contact_relationship ?? null,
      phone: v.contact_phone ?? null,
      created_by: ctx.userId,
    });
  }
  revalidatePath("/patients");
  return { ok: true, data: { id: data.id } };
}

export async function updatePatient(id: string, input: PatientInput): Promise<ActionResult<{ id: string }>> {
  const ctx = await requireSession();
  if (!can(ctx.active.role, "patients.edit")) return { ok: false, error: "No tiene permiso para editar pacientes." };
  const parsed = patientSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Revise los campos marcados.", fieldErrors: parsed.error.flatten().fieldErrors as Record<string, string[]> };
  const supabase = await createClient();
  const { data, error } = await supabase.from("patients").update(toRow(parsed.data)).eq("id", id).select("id").maybeSingle();
  if (error || !data) return { ok: false, error: error ? friendlyError(error) : "No se encontró el paciente o no tiene permiso." };
  revalidatePath(`/patients/${id}`);
  return { ok: true, data: { id } };
}

/** Recibe datos sin validar del cliente; Zod exige `understood === true`. */
export async function recordConsent(input: Omit<ConsentInput, "understood"> & { understood: boolean }): Promise<ActionResult<{ id: string }>> {
  await requireSession();
  const parsed = consentSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Revise el formulario." };
  const v = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("record_consent", {
    p_patient_id: v.patient_id,
    p_document_version: CONSENT_DOCUMENT_VERSION.replace(/^es/, v.language),
    p_language: v.language,
    p_signed_name: v.signed_name,
    p_signature_data: v.signature_data,
    p_accepts_reminders: v.accepts_reminders,
    p_screening_id: v.screening_id,
  });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath(`/patients/${v.patient_id}`);
  if (v.screening_id) revalidatePath(`/screenings/${v.screening_id}`);
  return { ok: true, data: { id: data as string } };
}

export async function withdrawConsent(_prev: unknown, formData: FormData): Promise<ActionResult> {
  await requireSession();
  const supabase = await createClient();
  const consentId = String(formData.get("consent_id") ?? "");
  const patientId = String(formData.get("patient_id") ?? "");
  const { error } = await supabase.rpc("withdraw_consent", { p_consent_id: consentId, p_reason: String(formData.get("reason") ?? "") });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath(`/patients/${patientId}`);
  return { ok: true, message: "Consentimiento retirado. El historial se conserva." };
}

export async function startScreening(_prev: unknown, formData: FormData): Promise<ActionResult> {
  await requireSession();
  const supabase = await createClient();
  const eventId = String(formData.get("screening_event_id") ?? "") || undefined;
  const { data, error } = await supabase.rpc("create_screening", {
    p_patient_id: String(formData.get("patient_id") ?? ""),
    p_location_id: String(formData.get("location_id") ?? ""),
    p_screening_event_id: eventId,
    p_camera_model: String(formData.get("camera_model") ?? "") || undefined,
    p_camera_serial: String(formData.get("camera_serial") ?? "") || undefined,
  });
  if (error || !data) return { ok: false, error: friendlyError(error) };
  redirect(`/screenings/${data}`);
}
