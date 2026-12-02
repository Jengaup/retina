import { describe, expect, it } from "vitest";
import { canTransition, captureStepFor, isPositive, requiresFollowUp, SCREENING_STATUSES, SCREENING_TRANSITIONS } from "@/lib/domain/screening-state";

describe("máquina de estados del estudio", () => {
  it("define transiciones para todos los estados", () => {
    for (const s of SCREENING_STATUSES) expect(SCREENING_TRANSITIONS[s]).toBeDefined();
  });

  it("no permite pasar de un estudio incompleto directamente a completed", () => {
    for (const s of ["draft", "consent_pending", "images_pending", "ready_for_analysis", "analysis_in_progress", "analysis_failed", "result_available"] as const) {
      expect(canTransition(s, "completed")).toBe(false);
    }
  });

  it("solo permite completar después de revisión clínica o seguimiento", () => {
    const into = SCREENING_STATUSES.filter((s) => canTransition(s, "completed"));
    expect(into.sort()).toEqual(["clinical_review_pending", "follow_up_in_progress"]);
  });

  it("los estados terminales no tienen salida", () => {
    expect(SCREENING_TRANSITIONS.completed).toHaveLength(0);
    expect(SCREENING_TRANSITIONS.cancelled).toHaveLength(0);
  });

  it("no se cancela un estudio con resultado", () => {
    for (const s of ["result_available", "clinical_review_pending", "referral_required", "follow_up_in_progress"] as const) {
      expect(canTransition(s, "cancelled")).toBe(false);
    }
  });

  it("asigna el paso del asistente correcto", () => {
    expect(captureStepFor("draft")).toBe("identity");
    expect(captureStepFor("consent_pending")).toBe("consent");
    expect(captureStepFor("ready_for_analysis")).toBe("images");
    expect(captureStepFor("analysis_failed")).toBe("analysis");
    expect(captureStepFor("referral_required")).toBe("result");
  });

  it("todo resultado distinto de no referible requiere seguimiento", () => {
    expect(requiresFollowUp("no_referable_dr_detected")).toBe(false);
    expect(requiresFollowUp("referable_dr_detected")).toBe(true);
    expect(requiresFollowUp("ungradable")).toBe(true);
    expect(isPositive("vision_threatening_dr_suspected")).toBe(true);
    expect(isPositive("ungradable")).toBe(false);
  });
});
