import type { Database } from "@/lib/supabase/database.types";

export type AiResult = Database["public"]["Enums"]["ai_result"];
export type ImageQuality = Database["public"]["Enums"]["image_quality"];
export type EyeSide = Database["public"]["Enums"]["eye_side"];

export interface RetinalImageInput {
  eye: EyeSide;
  mimeType: "image/jpeg" | "image/png";
  sha256: string;
  width: number;
  height: number;
  /** Descarga el binario desde almacenamiento privado; el proveedor real lo transmite cifrado (TLS). */
  getBytes: () => Promise<Uint8Array>;
  qualityFlags?: Record<string, unknown>;
}

export interface SubmitRetinalStudyInput {
  /** Clave de idempotencia: el mismo valor nunca debe generar dos estudios en el proveedor. */
  idempotencyKey: string;
  /** Identificador interno pseudónimo (UUID del estudio). Nunca se envía nombre ni expediente. */
  studyReference: string;
  images: [RetinalImageInput, RetinalImageInput];
  camera?: { model?: string | null; serial?: string | null };
  /** Solo para el proveedor simulado: fuerza un escenario de prueba. */
  testScenario?: MockScenario;
}

export interface ProviderSubmission {
  externalStudyId: string;
  acceptedAt: string;
  status: "accepted" | "duplicate";
}

export interface EyeFinding {
  result: AiResult;
  quality: ImageQuality;
}

export type ProviderResult =
  | { state: "pending"; externalStudyId: string }
  | {
      state: "completed";
      externalStudyId: string;
      overallResult: Exclude<AiResult, "analysis_error">;
      rightEye: EyeFinding;
      leftEye: EyeFinding;
      analyzedAt: string;
      provider: string;
      modelVersion: string;
      rawResponse: Record<string, unknown>;
      limitations: string;
      isSimulated: boolean;
    }
  | { state: "failed"; externalStudyId: string; error: string; retryable: boolean; rawResponse?: Record<string, unknown> };

export interface ValidationResult {
  ok: boolean;
  provider: string;
  modelVersion?: string;
  isSimulated: boolean;
  messages: string[];
}

export interface RetinalAIProvider {
  readonly key: string;
  readonly displayName: string;
  submitStudy(input: SubmitRetinalStudyInput): Promise<ProviderSubmission>;
  getResult(externalStudyId: string): Promise<ProviderResult>;
  validateConfiguration(): Promise<ValidationResult>;
}

export const MOCK_SCENARIOS = [
  "auto",
  "no_referable",
  "referable",
  "vision_threatening",
  "ungradable",
  "provider_error",
  "timeout",
] as const;
export type MockScenario = (typeof MOCK_SCENARIOS)[number];

export class ProviderError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
    this.name = "ProviderError";
  }
}
