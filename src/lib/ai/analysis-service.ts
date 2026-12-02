import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import { createAdminClient } from "@/lib/supabase/admin";
import { getRetinalAIProvider } from "./registry";
import { operationalRecommendation } from "./mock-provider";
import { ProviderError, type MockScenario, type RetinalImageInput } from "./types";

export interface AnalysisOutcome {
  status: Database["public"]["Enums"]["screening_status"];
  submitted: boolean;
  reason?: string;
  error?: string;
}

const POLL_INTERVAL_MS = 500;
const MAX_WAIT_MS = 15_000;

/**
 * Orquesta el análisis:
 *  1. request_analysis (con la sesión del usuario: valida rol, estado e idempotencia en la BD).
 *  2. Envía las imágenes al proveedor configurado con un identificador pseudónimo.
 *  3. Guarda la respuesta original y la normalizada con service role (record_ai_result).
 *  4. Ante cualquier fallo registra analysis_failed para permitir reintento.
 */
export async function runAnalysis(
  userClient: SupabaseClient<Database>,
  screeningId: string,
  idempotencyKey: string,
  testScenario?: MockScenario,
): Promise<AnalysisOutcome> {
  const { data: req, error: reqError } = await userClient.rpc("request_analysis", {
    p_screening_id: screeningId,
    p_idempotency_key: idempotencyKey,
  });
  if (reqError) throw reqError;
  const decision = req as { submit: boolean; reason?: string; status: AnalysisOutcome["status"] };
  if (!decision.submit) {
    return { status: decision.status, submitted: false, reason: decision.reason };
  }

  const admin = createAdminClient();
  const { data: orgConfig } = await admin
    .from("screenings")
    .select("organization_id, camera_model, camera_serial")
    .eq("id", screeningId)
    .single();
  const { data: integration } = orgConfig
    ? await admin
        .from("integration_configs")
        .select("provider_key")
        .eq("organization_id", orgConfig.organization_id)
        .eq("kind", "retinal_ai")
        .eq("enabled", true)
        .maybeSingle()
    : { data: null };
  const provider = getRetinalAIProvider(integration?.provider_key);

  const fail = async (message: string) => {
    await admin.rpc("record_ai_failure", { p_screening_id: screeningId, p_idempotency_key: idempotencyKey, p_error: message });
    return { status: "analysis_failed" as const, submitted: true, error: message };
  };

  try {
    const { data: images, error: imgError } = await admin
      .from("eye_images")
      .select("eye, mime_type, sha256, width, height, storage_bucket, storage_path, quality_flags")
      .eq("screening_id", screeningId)
      .eq("is_current", true);
    if (imgError || !images || images.length !== 2) {
      return await fail("No se encontraron las imágenes actuales de ambos ojos.");
    }
    const inputs = images.map<RetinalImageInput>((img) => ({
      eye: img.eye,
      mimeType: img.mime_type as RetinalImageInput["mimeType"],
      sha256: img.sha256,
      width: img.width,
      height: img.height,
      qualityFlags: (img.quality_flags ?? {}) as Record<string, unknown>,
      getBytes: async () => {
        const { data, error } = await admin.storage.from(img.storage_bucket).download(img.storage_path);
        if (error || !data) throw new ProviderError("No se pudo leer la imagen del almacenamiento", true);
        return new Uint8Array(await data.arrayBuffer());
      },
    })) as [RetinalImageInput, RetinalImageInput];

    const submission = await provider.submitStudy({
      idempotencyKey,
      studyReference: screeningId,
      images: inputs,
      camera: { model: orgConfig?.camera_model, serial: orgConfig?.camera_serial },
      testScenario: provider.key === "mock" ? testScenario : undefined,
    });

    const started = Date.now();
    for (;;) {
      const result = await provider.getResult(submission.externalStudyId);
      if (result.state === "completed") {
        const { error } = await admin.rpc("record_ai_result", {
          p_screening_id: screeningId,
          p_idempotency_key: idempotencyKey,
          p_provider: result.provider,
          p_model_version: result.modelVersion,
          p_external_study_id: result.externalStudyId,
          p_overall_result: result.overallResult,
          p_right_eye_result: result.rightEye.result,
          p_left_eye_result: result.leftEye.result,
          p_right_eye_quality: result.rightEye.quality,
          p_left_eye_quality: result.leftEye.quality,
          p_analyzed_at: result.analyzedAt,
          p_raw_response: result.rawResponse as Json,
          p_limitations: result.limitations,
          p_operational_recommendation: operationalRecommendation(result.overallResult),
          p_is_simulated: result.isSimulated,
        });
        if (error) return await fail("No se pudo guardar el resultado del proveedor.");
        return { status: "clinical_review_pending", submitted: true };
      }
      if (result.state === "failed") {
        return await fail(result.error);
      }
      if (Date.now() - started > MAX_WAIT_MS) {
        return await fail("El proveedor no respondió a tiempo. Puede reintentar el análisis.");
      }
      await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
    }
  } catch (e) {
    const message = e instanceof ProviderError ? e.message : "Error inesperado al comunicarse con el proveedor de IA.";
    return await fail(message);
  }
}
