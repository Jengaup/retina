import type { Database } from "@/lib/supabase/database.types";

export type ScreeningStatus = Database["public"]["Enums"]["screening_status"];
export type AiResult = Database["public"]["Enums"]["ai_result"];

export const SCREENING_STATUSES: readonly ScreeningStatus[] = [
  "draft",
  "consent_pending",
  "images_pending",
  "ready_for_analysis",
  "analysis_in_progress",
  "analysis_failed",
  "result_available",
  "clinical_review_pending",
  "referral_required",
  "follow_up_in_progress",
  "completed",
  "cancelled",
] as const;

/**
 * Espejo de public.screening_transition_allowed (la base de datos es la fuente de verdad).
 * Una prueba de integración verifica que ambas tablas coincidan.
 */
export const SCREENING_TRANSITIONS: Readonly<Record<ScreeningStatus, readonly ScreeningStatus[]>> = {
  draft: ["consent_pending", "cancelled"],
  consent_pending: ["images_pending", "cancelled"],
  images_pending: ["ready_for_analysis", "cancelled"],
  ready_for_analysis: ["analysis_in_progress", "images_pending", "cancelled"],
  analysis_in_progress: ["result_available", "analysis_failed"],
  analysis_failed: ["analysis_in_progress", "images_pending", "cancelled"],
  result_available: ["clinical_review_pending"],
  clinical_review_pending: ["completed", "referral_required", "images_pending"],
  referral_required: ["follow_up_in_progress"],
  follow_up_in_progress: ["completed"],
  completed: [],
  cancelled: [],
};

export function canTransition(from: ScreeningStatus, to: ScreeningStatus): boolean {
  return SCREENING_TRANSITIONS[from].includes(to);
}

export const TERMINAL_STATUSES: readonly ScreeningStatus[] = ["completed", "cancelled"];

export function isTerminal(status: ScreeningStatus): boolean {
  return TERMINAL_STATUSES.includes(status);
}

/** Paso visible del asistente de captura para cada estado. */
export type CaptureStep = "identity" | "consent" | "images" | "analysis" | "result";

export function captureStepFor(status: ScreeningStatus): CaptureStep {
  switch (status) {
    case "draft":
      return "identity";
    case "consent_pending":
      return "consent";
    case "images_pending":
    case "ready_for_analysis":
      return "images";
    case "analysis_in_progress":
    case "analysis_failed":
      return "analysis";
    default:
      return "result";
  }
}

export const POSITIVE_RESULTS: readonly AiResult[] = ["referable_dr_detected", "vision_threatening_dr_suspected"];

export function isPositive(result: AiResult | null | undefined): boolean {
  return !!result && POSITIVE_RESULTS.includes(result);
}

/** Todo resultado distinto de "no referible" requiere revisión o referido. */
export function requiresFollowUp(result: AiResult): boolean {
  return result !== "no_referable_dr_detected";
}
