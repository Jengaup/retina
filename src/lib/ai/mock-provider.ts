import { createHash } from "node:crypto";
import {
  ProviderError,
  type AiResult,
  type EyeFinding,
  type MockScenario,
  type ProviderResult,
  type ProviderSubmission,
  type RetinalAIProvider,
  type SubmitRetinalStudyInput,
  type ValidationResult,
} from "./types";

export const MOCK_PROVIDER_KEY = "mock";
export const MOCK_MODEL_VERSION = "mock-retina-0.1.0";
export const MOCK_LIMITATIONS =
  "RESULTADO SIMULADO. No proviene de un dispositivo autorizado por la FDA. Solo para desarrollo y demostraciones. " +
  "Herramienta de cernimiento; no sustituye la evaluación de un profesional de la salud.";

type Resolved = Exclude<MockScenario, "auto">;

interface StoredStudy {
  scenario: Resolved;
  submittedAt: number;
  input: Pick<SubmitRetinalStudyInput, "studyReference" | "idempotencyKey">;
  brightness: [number | null, number | null];
}

/**
 * Proveedor simulado determinista. No usa servicios externos ni modelos de lenguaje.
 * - Escenario explícito (testScenario) o derivado de forma determinista del identificador del estudio.
 * - Imágenes muy oscuras (brillo medio < 25) se tratan como no evaluables.
 * - Simula latencia, errores y tiempo de espera agotado.
 */
export class MockRetinalAIProvider implements RetinalAIProvider {
  readonly key = MOCK_PROVIDER_KEY;
  readonly displayName = "Proveedor simulado (demostración)";
  private readonly studies = new Map<string, StoredStudy>();
  private readonly byIdempotencyKey = new Map<string, string>();

  constructor(private readonly options: { latencyMs?: number; now?: () => number } = {}) {}

  private now() {
    return this.options.now ? this.options.now() : Date.now();
  }

  private async delay() {
    const ms = this.options.latencyMs ?? 0;
    if (ms > 0) await new Promise((r) => setTimeout(r, ms));
  }

  static resolveScenario(input: Pick<SubmitRetinalStudyInput, "studyReference" | "testScenario">): Resolved {
    if (input.testScenario && input.testScenario !== "auto") return input.testScenario;
    const byte = createHash("sha256").update(input.studyReference).digest()[0]!;
    const bucket = byte % 10;
    if (bucket <= 5) return "no_referable";
    if (bucket <= 7) return "referable";
    if (bucket === 8) return "vision_threatening";
    return "ungradable";
  }

  async submitStudy(input: SubmitRetinalStudyInput): Promise<ProviderSubmission> {
    await this.delay();
    if (input.images.length !== 2 || new Set(input.images.map((i) => i.eye)).size !== 2) {
      throw new ProviderError("Se requieren imágenes de ambos ojos", false);
    }
    const existing = this.byIdempotencyKey.get(input.idempotencyKey);
    if (existing) {
      return { externalStudyId: existing, acceptedAt: new Date(this.now()).toISOString(), status: "duplicate" };
    }
    let scenario = MockRetinalAIProvider.resolveScenario(input);
    if (scenario === "provider_error" && input.testScenario === "provider_error") {
      throw new ProviderError("Simulación: el proveedor rechazó la solicitud (HTTP 503)", true);
    }
    const brightness = input.images.map((i) => {
      const b = i.qualityFlags?.["mean_brightness"];
      return typeof b === "number" ? b : null;
    }) as [number | null, number | null];
    if ((input.testScenario ?? "auto") === "auto" && brightness.some((b) => b !== null && b < 25)) {
      scenario = "ungradable";
    }
    const externalStudyId =
      "MOCK-" + createHash("sha256").update(input.idempotencyKey).digest("hex").slice(0, 12).toUpperCase();
    this.studies.set(externalStudyId, {
      scenario,
      submittedAt: this.now(),
      input: { studyReference: input.studyReference, idempotencyKey: input.idempotencyKey },
      brightness,
    });
    this.byIdempotencyKey.set(input.idempotencyKey, externalStudyId);
    return { externalStudyId, acceptedAt: new Date(this.now()).toISOString(), status: "accepted" };
  }

  async getResult(externalStudyId: string): Promise<ProviderResult> {
    await this.delay();
    const study = this.studies.get(externalStudyId);
    if (!study) {
      return { state: "failed", externalStudyId, error: "Estudio desconocido para el proveedor simulado", retryable: false };
    }
    if (study.scenario === "timeout") {
      return { state: "pending", externalStudyId };
    }
    if (study.scenario === "provider_error") {
      return {
        state: "failed",
        externalStudyId,
        error: "Simulación: error interno del proveedor",
        retryable: true,
        rawResponse: { simulated: true, error_code: "SIMULATED_INTERNAL_ERROR" },
      };
    }
    const { overall, right, left } = findingsFor(study.scenario);
    const analyzedAt = new Date(this.now()).toISOString();
    return {
      state: "completed",
      externalStudyId,
      overallResult: overall,
      rightEye: right,
      leftEye: left,
      analyzedAt,
      provider: this.key,
      modelVersion: MOCK_MODEL_VERSION,
      limitations: MOCK_LIMITATIONS,
      isSimulated: true,
      rawResponse: {
        simulated: true,
        disclaimer: "SIMULATED RESULT - NOT FOR CLINICAL USE",
        external_study_id: externalStudyId,
        scenario: study.scenario,
        model_version: MOCK_MODEL_VERSION,
        analyzed_at: analyzedAt,
        eyes: { right, left },
        input_brightness: study.brightness,
      },
    };
  }

  async validateConfiguration(): Promise<ValidationResult> {
    return {
      ok: true,
      provider: this.key,
      modelVersion: MOCK_MODEL_VERSION,
      isSimulated: true,
      messages: [
        "Proveedor simulado activo. Los resultados NO son clínicos.",
        "Para uso real se requiere un proveedor autorizado por la FDA, contrato BAA y validación.",
      ],
    };
  }
}

function findingsFor(s: Exclude<MockScenario, "auto" | "timeout" | "provider_error">): {
  overall: Exclude<AiResult, "analysis_error">;
  right: EyeFinding;
  left: EyeFinding;
} {
  switch (s) {
    case "no_referable":
      return {
        overall: "no_referable_dr_detected",
        right: { result: "no_referable_dr_detected", quality: "good" },
        left: { result: "no_referable_dr_detected", quality: "good" },
      };
    case "referable":
      return {
        overall: "referable_dr_detected",
        right: { result: "referable_dr_detected", quality: "good" },
        left: { result: "no_referable_dr_detected", quality: "adequate" },
      };
    case "vision_threatening":
      return {
        overall: "vision_threatening_dr_suspected",
        right: { result: "vision_threatening_dr_suspected", quality: "good" },
        left: { result: "referable_dr_detected", quality: "good" },
      };
    case "ungradable":
      return {
        overall: "ungradable",
        right: { result: "ungradable", quality: "ungradable" },
        left: { result: "no_referable_dr_detected", quality: "adequate" },
      };
  }
}

/** Recomendación operativa derivada del resultado normalizado (no es una indicación de tratamiento). */
export function operationalRecommendation(result: Exclude<AiResult, "analysis_error">): string {
  switch (result) {
    case "no_referable_dr_detected":
      return "Revisión clínica del resultado. Programar nuevo cernimiento en 12 meses según criterio médico.";
    case "referable_dr_detected":
      return "Revisión clínica y referido a optometría u oftalmología.";
    case "vision_threatening_dr_suspected":
      return "Revisión clínica prioritaria y referido urgente a oftalmología.";
    case "ungradable":
      return "Repetir imágenes. Si no se obtienen imágenes evaluables, referir para evaluación presencial.";
  }
}
