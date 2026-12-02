"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { referralSchema, reviewSchema } from "@/lib/domain/schemas";
import { friendlyError, type ActionResult } from "@/lib/errors";

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

export async function confirmIdentity(_prev: unknown, fd: FormData): Promise<ActionResult> {
  await requireSession();
  if (fd.get("identity_checked") !== "on") return { ok: false, error: "Confirme que verificó la identidad del paciente." };
  const supabase = await createClient();
  const id = str(fd, "screening_id");
  const { error } = await supabase.rpc("confirm_screening_identity", { p_screening_id: id });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath(`/screenings/${id}`);
  return { ok: true };
}

export async function requestRetake(_prev: unknown, fd: FormData): Promise<ActionResult> {
  await requireSession();
  const supabase = await createClient();
  const id = str(fd, "screening_id");
  const eye = str(fd, "eye") === "left" ? "left" : "right";
  const { error } = await supabase.rpc("request_image_retake", { p_screening_id: id, p_eye: eye, p_reason: str(fd, "reason") || undefined });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath(`/screenings/${id}`);
  return { ok: true, message: "Puede cargar una nueva imagen." };
}

export async function submitReview(_prev: unknown, fd: FormData): Promise<ActionResult> {
  await requireSession();
  const parsed = reviewSchema.safeParse({ screening_id: str(fd, "screening_id"), decision: str(fd, "decision"), observations: str(fd, "observations") });
  if (!parsed.success) return { ok: false, error: "Seleccione una decisión." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("submit_clinical_review", {
    p_screening_id: parsed.data.screening_id,
    p_decision: parsed.data.decision,
    p_observations: parsed.data.observations,
  });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath(`/screenings/${parsed.data.screening_id}`);
  return { ok: true, message: "Revisión clínica registrada." };
}

export async function createReferral(_prev: unknown, fd: FormData): Promise<ActionResult> {
  await requireSession();
  const parsed = referralSchema.safeParse({
    screening_id: str(fd, "screening_id"),
    provider_id: str(fd, "provider_id"),
    priority: str(fd, "priority"),
    reason: str(fd, "reason"),
  });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Revise el formulario." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_referral", {
    p_screening_id: parsed.data.screening_id,
    p_provider_id: parsed.data.provider_id,
    p_priority: parsed.data.priority,
    p_reason: parsed.data.reason,
  });
  if (error || !data) return { ok: false, error: friendlyError(error) };
  redirect(`/referrals/${data}`);
}

export async function cancelScreening(_prev: unknown, fd: FormData): Promise<ActionResult> {
  await requireSession();
  const supabase = await createClient();
  const id = str(fd, "screening_id");
  const { error } = await supabase.rpc("cancel_screening", { p_screening_id: id, p_reason: str(fd, "reason") });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath(`/screenings/${id}`);
  return { ok: true, message: "Estudio cancelado. El historial se conserva." };
}
