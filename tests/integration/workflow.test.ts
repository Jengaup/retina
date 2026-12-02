import { beforeAll, describe, expect, it } from "vitest";
import { runAnalysis } from "@/lib/ai/analysis-service";
import { SCREENING_STATUSES, canTransition } from "@/lib/domain/screening-state";
import { admin, id, must, ORG_A, PROV_A1, screeningReadyForImages, signIn, statusOf, uploadEye, USERS, type DB } from "./helpers";

let coordA: DB, revA: DB, adminA: DB;
beforeAll(async () => {
  [coordA, revA, adminA] = await Promise.all([signIn(USERS.coordA), signIn(USERS.revA), signIn(USERS.adminA)]);
});

async function readyForAnalysis() {
  const s = await screeningReadyForImages(coordA);
  await uploadEye(coordA, ORG_A, s.screeningId, "right");
  await uploadEye(coordA, ORG_A, s.screeningId, "left");
  return s;
}

describe("máquina de estados: TypeScript y SQL coinciden", () => {
  it("todas las combinaciones coinciden", async () => {
    for (const from of SCREENING_STATUSES) {
      for (const to of SCREENING_STATUSES) {
        const sql = await must(coordA.rpc("screening_transition_allowed", { p_from: from, p_to: to }));
        expect([from, to, sql]).toEqual([from, to, canTransition(from, to)]);
      }
    }
  });

  it("la base de datos rechaza saltos de estado directos", async () => {
    const { screeningId } = await screeningReadyForImages(coordA);
    const { error, data } = await coordA.from("screenings").update({ status: "completed" }).eq("id", screeningId).select();
    expect(error !== null || (data ?? []).length === 0).toBe(true);
    expect(await statusOf(coordA, screeningId)).toBe("images_pending");
  });
});

describe("5. Carga de ambos ojos", () => {
  it("con un ojo sigue pendiente; con ambos queda listo para análisis", async () => {
    const { screeningId } = await screeningReadyForImages(coordA);
    await uploadEye(coordA, ORG_A, screeningId, "right");
    expect(await statusOf(coordA, screeningId)).toBe("images_pending");
    const { error } = await coordA.rpc("request_analysis", { p_screening_id: screeningId, p_idempotency_key: crypto.randomUUID() });
    expect(error).not.toBeNull();
    await uploadEye(coordA, ORG_A, screeningId, "left", "fondo-oi-demo.png");
    expect(await statusOf(coordA, screeningId)).toBe("ready_for_analysis");
    const { data: imgs } = await coordA.from("eye_images").select("eye, sha256, is_current").eq("screening_id", screeningId);
    expect(imgs!.filter((i) => i.is_current).map((i) => i.eye).sort()).toEqual(["left", "right"]);
    expect(imgs!.every((i) => /^[0-9a-f]{64}$/.test(i.sha256))).toBe(true);
  });

  it("reemplazar un ojo conserva la imagen anterior como no vigente", async () => {
    const { screeningId } = await screeningReadyForImages(coordA);
    await uploadEye(coordA, ORG_A, screeningId, "right");
    await uploadEye(coordA, ORG_A, screeningId, "right");
    const { data } = await coordA.from("eye_images").select("is_current").eq("screening_id", screeningId).eq("eye", "right");
    expect(data!.length).toBe(2);
    expect(data!.filter((d) => d.is_current).length).toBe(1);
  });
});

describe("6. Rechazo de archivos inválidos (servidor)", () => {
  it("no registra imágenes sin objeto en almacenamiento ni con ruta de otro estudio", async () => {
    const { screeningId } = await screeningReadyForImages(coordA);
    const base = { p_screening_id: screeningId, p_eye: "right" as const, p_mime_type: "image/jpeg", p_size_bytes: 5000, p_width: 1024, p_height: 1024, p_sha256: "a".repeat(64) };
    const missing = await coordA.rpc("register_eye_image", { ...base, p_storage_path: `${ORG_A}/${screeningId}/right-${crypto.randomUUID()}.jpg` });
    expect(missing.error).not.toBeNull();
    const other = await coordA.rpc("register_eye_image", { ...base, p_storage_path: `${ORG_A}/${id("screening-9")}/right-x.jpg` });
    expect(other.error).not.toBeNull();
    const badMime = await coordA.rpc("register_eye_image", { ...base, p_mime_type: "application/pdf", p_storage_path: `${ORG_A}/${screeningId}/right-y.jpg` });
    expect(badMime.error).not.toBeNull();
  });

  it("el bucket rechaza tipos no permitidos", async () => {
    const { screeningId } = await screeningReadyForImages(coordA);
    const up = await coordA.storage.from("retinal-images").upload(`${ORG_A}/${screeningId}/right-${crypto.randomUUID()}.pdf`, new Blob(["%PDF-1.4"], { type: "application/pdf" }), { contentType: "application/pdf" });
    expect(up.error).not.toBeNull();
  });
});

describe("7. Envío idempotente", () => {
  it("la misma clave no crea un segundo análisis", async () => {
    const { screeningId } = await readyForAnalysis();
    const key = crypto.randomUUID();
    const first = await runAnalysis(coordA, screeningId, key, "no_referable");
    expect(first.submitted).toBe(true);
    const again = await runAnalysis(coordA, screeningId, key, "no_referable");
    expect(again.submitted).toBe(false);
    expect(again.reason).toBe("duplicate_request");
    // Con otra clave tampoco se reenvía: el estudio ya tiene resultado.
    await expect(runAnalysis(coordA, screeningId, crypto.randomUUID(), "referable")).rejects.toThrow(/no está listo/);
    const { count } = await coordA.from("ai_assessments").select("id", { count: "exact", head: true }).eq("screening_id", screeningId);
    expect(count).toBe(1);
  });

  it("envíos simultáneos con la misma clave producen un solo envío", async () => {
    const { screeningId } = await readyForAnalysis();
    const key = crypto.randomUUID();
    const results = await Promise.all([1, 2, 3].map(() => coordA.rpc("request_analysis", { p_screening_id: screeningId, p_idempotency_key: key })));
    const submits = results.filter((r) => (r.data as { submit?: boolean } | null)?.submit === true);
    expect(submits.length).toBe(1);
  });
});

describe("8. Resultado positivo crea seguimiento", () => {
  it("un resultado referible crea referido pendiente y notifica", async () => {
    const { screeningId } = await readyForAnalysis();
    const out = await runAnalysis(coordA, screeningId, crypto.randomUUID(), "referable");
    expect(out.status).toBe("clinical_review_pending");
    const { data: ref } = await coordA.from("referrals").select("status, priority").eq("screening_id", screeningId).single();
    expect(ref!.status).toBe("pending");
    const { data: notes } = await admin().from("notifications").select("template_key, channel").eq("related_entity_id", screeningId);
    expect(notes!.length).toBeGreaterThan(0);
    // Solo notificaciones internas al personal; nunca SMS/WhatsApp con resultados.
    expect(notes!.every((n) => n.channel === "internal")).toBe(true);
  });

  it("sospecha que amenaza la visión crea referido urgente", async () => {
    const { screeningId } = await readyForAnalysis();
    await runAnalysis(coordA, screeningId, crypto.randomUUID(), "vision_threatening");
    const { data: ref } = await coordA.from("referrals").select("priority").eq("screening_id", screeningId).single();
    expect(ref!.priority).toBe("urgent");
  });

  it("un resultado no referible no crea referido y queda para revisión", async () => {
    const { screeningId } = await readyForAnalysis();
    const out = await runAnalysis(coordA, screeningId, crypto.randomUUID(), "no_referable");
    expect(out.status).toBe("clinical_review_pending");
    const { data } = await coordA.from("referrals").select("id").eq("screening_id", screeningId);
    expect(data).toEqual([]);
  });
});

describe("9. Resultado no evaluable solicita repetir imagen", () => {
  it("permite solicitar repetición y vuelve a imágenes pendientes", async () => {
    const { screeningId } = await readyForAnalysis();
    await runAnalysis(coordA, screeningId, crypto.randomUUID(), "ungradable");
    const { data: ai } = await coordA.from("ai_assessments").select("overall_result, operational_recommendation").eq("screening_id", screeningId).single();
    expect(ai!.overall_result).toBe("ungradable");
    expect(ai!.operational_recommendation).toMatch(/repetir|Repita|repet/i);
    await must(coordA.rpc("request_image_retake", { p_screening_id: screeningId, p_eye: "right", p_reason: "Imagen oscura" }));
    expect(await statusOf(coordA, screeningId)).toBe("images_pending");
    const { data: cur } = await coordA.from("eye_images").select("eye").eq("screening_id", screeningId).eq("is_current", true);
    expect(cur!.map((c) => c.eye)).toEqual(["left"]);
    await uploadEye(coordA, ORG_A, screeningId, "right");
    expect(await statusOf(coordA, screeningId)).toBe("ready_for_analysis");
  });

  it("no permite repetir imágenes de un resultado evaluable", async () => {
    const { screeningId } = await readyForAnalysis();
    await runAnalysis(coordA, screeningId, crypto.randomUUID(), "no_referable");
    const { error } = await coordA.rpc("request_image_retake", { p_screening_id: screeningId, p_eye: "right" });
    expect(error).not.toBeNull();
  });
});

describe("10–11. Inmutabilidad del resultado de IA y revisión separada", () => {
  it("nadie puede modificar ni borrar el resultado original, ni siquiera service role", async () => {
    const { screeningId } = await readyForAnalysis();
    await runAnalysis(coordA, screeningId, crypto.randomUUID(), "referable");
    const { data: ai } = await coordA.from("ai_assessments").select("id").eq("screening_id", screeningId).single();
    const svc = admin();
    const upd = await svc.from("ai_assessments").update({ overall_result: "no_referable_dr_detected" }).eq("id", ai!.id);
    expect(upd.error?.message).toMatch(/inmutable|no se puede|not allowed|modific/i);
    const del = await svc.from("ai_assessments").delete().eq("id", ai!.id);
    expect(del.error).not.toBeNull();
    const ins = await coordA.from("ai_assessments").insert({} as never);
    expect(ins.error).not.toBeNull();
    const rec = await coordA.rpc("record_ai_failure", { p_screening_id: screeningId, p_idempotency_key: crypto.randomUUID(), p_error: "x" });
    expect(rec.error).not.toBeNull();
  });

  it("la revisión clínica se guarda aparte y no cambia el resultado de IA", async () => {
    const { screeningId } = await readyForAnalysis();
    await runAnalysis(coordA, screeningId, crypto.randomUUID(), "referable");
    const { error: noObs } = await revA.rpc("submit_clinical_review", { p_screening_id: screeningId, p_decision: "no_referral_needed" });
    expect(noObs).not.toBeNull();
    const reviewId = await must(revA.rpc("submit_clinical_review", {
      p_screening_id: screeningId, p_decision: "no_referral_needed", p_observations: "Hallazgo no confirmado en evaluación clínica (demo).",
    }));
    const { data: rv } = await revA.from("clinical_reviews").select("decision, ai_assessment_id, reviewer_id").eq("id", reviewId).single();
    expect(rv!.decision).toBe("no_referral_needed");
    const { data: ai } = await revA.from("ai_assessments").select("id, overall_result").eq("screening_id", screeningId).single();
    expect(ai!.overall_result).toBe("referable_dr_detected");
    expect(rv!.ai_assessment_id).toBe(ai!.id);
    expect(await statusOf(revA, screeningId)).toBe("completed");
    const { data: ref } = await coordA.from("referrals").select("status").eq("screening_id", screeningId).single();
    expect(ref!.status).toBe("cancelled");
    const upd = await admin().from("clinical_reviews").update({ decision: "refer_urgent" }).eq("id", reviewId);
    expect(upd.error).not.toBeNull();
  });
});

describe("12. Referido y seguimiento", () => {
  it("flujo completo: revisión → contacto → cita → completado", async () => {
    const { screeningId } = await readyForAnalysis();
    await runAnalysis(coordA, screeningId, crypto.randomUUID(), "referable");
    await must(revA.rpc("submit_clinical_review", { p_screening_id: screeningId, p_decision: "refer_routine" }));
    expect(await statusOf(coordA, screeningId)).toBe("referral_required");
    const { data: ref } = await coordA.from("referrals").select("id").eq("screening_id", screeningId).single();
    await must(coordA.rpc("update_referral", { p_referral_id: ref!.id, p_priority: "priority", p_provider_id: PROV_A1 }));
    await must(coordA.rpc("log_follow_up_attempt", { p_referral_id: ref!.id, p_method: "phone", p_outcome: "no_answer" }));
    await must(coordA.rpc("log_follow_up_attempt", { p_referral_id: ref!.id, p_method: "phone", p_outcome: "reached" }));
    expect(await statusOf(coordA, screeningId)).toBe("follow_up_in_progress");
    const { error: early } = await coordA.rpc("complete_referral", { p_referral_id: ref!.id });
    expect(early).not.toBeNull();
    const when = new Date(Date.now() + 7 * 864e5).toISOString();
    const apptId = await must(coordA.rpc("schedule_appointment", { p_referral_id: ref!.id, p_scheduled_for: when, p_transport_arranged: true }));
    const { data: r1 } = await coordA.from("referrals").select("status").eq("id", ref!.id).single();
    expect(r1!.status).toBe("scheduled");
    const { data: reminder } = await admin().from("notifications").select("payload, status").eq("related_entity_id", apptId).maybeSingle();
    if (reminder) expect(JSON.stringify(reminder.payload)).not.toMatch(/retinopat|diagn|resultado/i);
    await must(coordA.rpc("update_appointment_status", { p_appointment_id: apptId, p_status: "completed" }));
    await must(coordA.rpc("complete_referral", { p_referral_id: ref!.id, p_outcome_notes: "Evaluación realizada (demo)." }));
    expect(await statusOf(coordA, screeningId)).toBe("completed");
    const { count } = await coordA.from("follow_up_attempts").select("id", { count: "exact", head: true }).eq("referral_id", ref!.id);
    expect(count).toBe(2);
  });

  it("cerrar sin completar exige justificación", async () => {
    const { screeningId } = await readyForAnalysis();
    await runAnalysis(coordA, screeningId, crypto.randomUUID(), "referable");
    await must(revA.rpc("submit_clinical_review", { p_screening_id: screeningId, p_decision: "refer_urgent" }));
    const { data: ref } = await coordA.from("referrals").select("id, priority").eq("screening_id", screeningId).single();
    expect(ref!.priority).toBe("urgent");
    await must(coordA.rpc("log_follow_up_attempt", { p_referral_id: ref!.id, p_method: "phone", p_outcome: "declined" }));
    const { error } = await coordA.rpc("close_referral", { p_referral_id: ref!.id, p_status: "declined", p_justification: "no" });
    expect(error).not.toBeNull();
    await must(coordA.rpc("close_referral", { p_referral_id: ref!.id, p_status: "declined", p_justification: "Paciente rechazó la cita tras orientación." }));
    expect(await statusOf(coordA, screeningId)).toBe("completed");
  });
});

describe("13. Auditoría de cambios críticos", () => {
  it("registra transiciones, revisión, referido y accesos con el actor", async () => {
    const { screeningId } = await readyForAnalysis();
    await runAnalysis(coordA, screeningId, crypto.randomUUID(), "referable");
    await must(revA.rpc("submit_clinical_review", { p_screening_id: screeningId, p_decision: "refer_routine" }));
    await must(coordA.rpc("log_sensitive_access", { p_organization_id: ORG_A, p_entity_type: "screenings", p_entity_id: screeningId, p_action: "view.screening" }));
    const { data: ev } = await adminA.from("audit_events").select("action, actor_id, details").eq("organization_id", ORG_A).eq("entity_id", screeningId);
    const actions = ev!.map((e) => e.action);
    expect(actions).toEqual(expect.arrayContaining(["screenings.insert", "screenings.update", "view.screening"]));
    expect(ev!.filter((e) => e.action === "view.screening").every((e) => e.actor_id)).toBe(true);
    const { data: tr } = await coordA.from("screening_status_transitions").select("from_status, to_status").eq("screening_id", screeningId).order("created_at");
    expect(tr!.map((t) => t.to_status)).toEqual([
      "draft", "consent_pending", "images_pending", "ready_for_analysis", "analysis_in_progress", "result_available", "clinical_review_pending", "referral_required",
    ]);
    const { data: rev } = await adminA.from("audit_events").select("action").eq("action", "clinical_reviews.insert").limit(1);
    expect(rev!.length).toBe(1);
    // La auditoría no contiene datos personales en claro.
    const { data: pat } = await adminA.from("audit_events").select("details").eq("action", "patients.insert").limit(5);
    expect(JSON.stringify(pat)).not.toMatch(/date_of_birth"\s*:\s*"\d{4}/);
  });

  it("la auditoría no se puede modificar ni borrar", async () => {
    const { data } = await admin().from("audit_events").select("id").limit(1).single();
    expect((await admin().from("audit_events").update({ action: "x" }).eq("id", data!.id)).error).not.toBeNull();
    expect((await admin().from("audit_events").delete().eq("id", data!.id)).error).not.toBeNull();
  });

  it("solo se aceptan acciones de acceso sensibles conocidas", async () => {
    const { error } = await coordA.rpc("log_sensitive_access", { p_organization_id: ORG_A, p_entity_type: "x", p_entity_id: id("screening-9"), p_action: "patients.delete" });
    expect(error).not.toBeNull();
  });
});

describe("16. Recuperación ante falla del proveedor", () => {
  it("un error deja el estudio en analysis_failed y permite reintentar", async () => {
    const { screeningId } = await readyForAnalysis();
    const failed = await runAnalysis(coordA, screeningId, crypto.randomUUID(), "provider_error");
    expect(failed.status).toBe("analysis_failed");
    expect(failed.error).toBeTruthy();
    const { count: none } = await coordA.from("ai_assessments").select("id", { count: "exact", head: true }).eq("screening_id", screeningId);
    expect(none).toBe(0);
    const ok = await runAnalysis(coordA, screeningId, crypto.randomUUID(), "no_referable");
    expect(ok.submitted).toBe(true);
    expect(ok.status).toBe("clinical_review_pending");
    const { data: s } = await coordA.from("screenings").select("analysis_attempts, last_error").eq("id", screeningId).single();
    expect(s!.analysis_attempts).toBe(2);
    expect(s!.last_error).toBeNull();
  });

  it("un análisis abandonado por más de 5 minutos se puede reintentar", async () => {
    // Estudio semilla 6 quedó en analysis_in_progress hace 1 hora.
    const sid = id("screening-6");
    const out = await runAnalysis(coordA, sid, crypto.randomUUID(), "no_referable");
    expect(out.submitted).toBe(true);
    const { data: tr } = await coordA.from("screening_status_transitions").select("to_status, reason").eq("screening_id", sid).order("created_at", { ascending: false }).limit(4);
    expect(tr!.map((t) => t.to_status)).toContain("analysis_failed");
  });
});
