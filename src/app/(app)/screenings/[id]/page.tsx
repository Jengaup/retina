import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CheckCircle2, Circle, FileDown, Info, ShieldCheck, Stethoscope } from "lucide-react";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { logSensitiveAccess } from "@/lib/audit";
import { can } from "@/lib/domain/permissions";
import { captureStepFor, isPositive, type CaptureStep } from "@/lib/domain/screening-state";
import { DECISION_LABELS, EYE_LABELS, PRIORITY_LABELS, QUALITY_LABELS, RESULT_LABELS, SPECIALTY_LABELS, STATUS_LABELS } from "@/lib/domain/labels";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ResultBadge, ReferralStatusBadge, StatusBadge, resultTone } from "@/components/status-badge";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/submit-button";
import { cn, formatDate, formatDateTime } from "@/lib/utils";
import { EyeUploader, type CurrentImage } from "./eye-uploader";
import { AnalysisLauncher, AnalysisPoller } from "./analysis-controls";
import { cancelScreening, confirmIdentity, createReferral, requestRetake, submitReview } from "../actions";

export const metadata: Metadata = { title: "Estudio de cernimiento" };

const STEPS: { key: CaptureStep; label: string }[] = [
  { key: "identity", label: "Identidad" },
  { key: "consent", label: "Consentimiento" },
  { key: "images", label: "Imágenes" },
  { key: "analysis", label: "Análisis" },
  { key: "result", label: "Resultado" },
];

export default async function ScreeningPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireSession();
  const role = ctx.active.role;
  const supabase = await createClient();

  const { data: s } = await supabase
    .from("screenings")
    .select(
      "*, patients(id, first_name, last_name, date_of_birth, medical_record_number, municipality), locations(name), screening_events(name, event_date), consents(status, obtained_at, document_version)",
    )
    .eq("id", id)
    .eq("organization_id", ctx.active.organization_id)
    .maybeSingle();
  if (!s || !s.patients) notFound();

  await logSensitiveAccess(supabase, { organizationId: s.organization_id, action: "view.screening", entityType: "screenings", entityId: s.id });

  const [{ data: images }, { data: assessments }, { data: reviews }, { data: transitions }, { data: referrals }, { data: providers }, { data: integration }] =
    await Promise.all([
      supabase.from("eye_images").select("*").eq("screening_id", id).order("created_at", { ascending: false }),
      supabase.from("ai_assessments").select("*").eq("screening_id", id).order("created_at", { ascending: false }),
      supabase.from("clinical_reviews").select("*").eq("screening_id", id).order("reviewed_at", { ascending: false }),
      supabase.from("screening_status_transitions").select("*").eq("screening_id", id).order("created_at", { ascending: true }),
      can(role, "referrals.view")
        ? supabase.from("referrals").select("id, status, priority, reason, referral_provider_id, referral_providers(name)").eq("screening_id", id).order("created_at", { ascending: false })
        : Promise.resolve({ data: [] as never[] }),
      can(role, "referrals.manage")
        ? supabase.from("referral_providers").select("id, name, specialty, municipality").eq("organization_id", s.organization_id).eq("active", true).order("name")
        : Promise.resolve({ data: [] as never[] }),
      supabase.from("integration_configs").select("provider_key").eq("organization_id", s.organization_id).eq("kind", "retinal_ai").eq("enabled", true).maybeSingle(),
    ]);

  const actorIds = [...new Set([...(transitions ?? []).map((t) => t.actor_id), ...(reviews ?? []).map((r) => r.reviewer_id), s.operator_id].filter(Boolean))] as string[];
  const { data: profiles } = actorIds.length ? await supabase.from("profiles").select("id, full_name").in("id", actorIds) : { data: [] };
  const nameOf = (uid: string | null) => (uid ? profiles?.find((p) => p.id === uid)?.full_name || "Usuario" : "Sistema");

  const current = (eye: "right" | "left"): CurrentImage | null => {
    const img = images?.find((i) => i.eye === eye && i.is_current);
    if (!img) return null;
    const flags = (img.quality_flags ?? {}) as { warnings?: string[] };
    return { id: img.id, width: img.width, height: img.height, sha256: img.sha256, warnings: flags.warnings ?? [] };
  };
  const ai = assessments?.[0];
  const openReferral = referrals?.find((r) => ["pending", "contacting", "scheduled"].includes(r.status));
  const step = captureStepFor(s.status);
  const stepIndex = STEPS.findIndex((x) => x.key === step);
  const canCapture = can(role, "screenings.capture");
  // El proveedor simulado se usa cuando no hay integración real habilitada.
  const isMock = (integration?.provider_key ?? "mock") === "mock";
  const p = s.patients;

  return (
    <>
      <PageHeader
        title={`Estudio: ${p.first_name} ${p.last_name}`}
        description={`${s.locations?.name ?? ""}${s.screening_events ? ` · ${s.screening_events.name} (${formatDate(s.screening_events.event_date)})` : ""} · Operador: ${nameOf(s.operator_id)}`}
        actions={
          <>
            <StatusBadge status={s.status} />
            {ai ? (
              <Button asChild variant="outline">
                <a href={`/api/screenings/${s.id}/summary`} download>
                  <FileDown aria-hidden="true" /> Resumen PDF (demo)
                </a>
              </Button>
            ) : null}
          </>
        }
      />

      <nav aria-label="Progreso del estudio" className="mb-5">
        <ol className="grid grid-cols-5 gap-1 text-center text-xs sm:text-sm">
          {STEPS.map((st, i) => {
            const done = i < stepIndex || s.status === "completed";
            const active = i === stepIndex && s.status !== "completed" && s.status !== "cancelled";
            return (
              <li key={st.key} aria-current={active ? "step" : undefined} className={cn("flex flex-col items-center gap-1 rounded-md p-1", active && "bg-secondary font-semibold")}>
                {done ? <CheckCircle2 className="size-6 text-success" aria-hidden="true" /> : <Circle className={cn("size-6", active ? "text-primary" : "text-muted-foreground")} aria-hidden="true" />}
                <span>
                  {st.label}
                  <span className="sr-only">{done ? " (completado)" : active ? " (paso actual)" : " (pendiente)"}</span>
                </span>
              </li>
            );
          })}
        </ol>
      </nav>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="flex flex-col gap-4 lg:col-span-2">
          {s.status === "cancelled" ? (
            <Alert tone="warning">
              <AlertTitle>Estudio cancelado</AlertTitle>
              <AlertDescription>{s.cancelled_reason}</AlertDescription>
            </Alert>
          ) : null}

          {/* Paso 1: identidad */}
          {s.status === "draft" ? (
            <Card>
              <CardHeader>
                <CardTitle>Confirme la identidad del paciente</CardTitle>
                <CardDescription>Pida al paciente que diga su nombre completo y fecha de nacimiento.</CardDescription>
              </CardHeader>
              <CardContent>
                <dl className="mb-4 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-lg">
                  <dt className="font-semibold">Nombre</dt>
                  <dd>{p.first_name} {p.last_name}</dd>
                  <dt className="font-semibold">Nacimiento</dt>
                  <dd>{formatDate(p.date_of_birth)}</dd>
                  <dt className="font-semibold">Expediente</dt>
                  <dd>{p.medical_record_number ?? "—"}</dd>
                </dl>
                {canCapture ? (
                  <ActionForm action={confirmIdentity} className="flex flex-col gap-3">
                    <input type="hidden" name="screening_id" value={s.id} />
                    <label className="flex min-h-11 items-center gap-3 font-semibold">
                      <input type="checkbox" name="identity_checked" className="size-6" required />
                      Verifiqué nombre y fecha de nacimiento con el paciente
                    </label>
                    <SubmitButton size="lg" pendingText="Confirmando…">
                      <ShieldCheck aria-hidden="true" /> Confirmar identidad
                    </SubmitButton>
                  </ActionForm>
                ) : null}
              </CardContent>
            </Card>
          ) : null}

          {/* Paso 2: consentimiento */}
          {s.status === "consent_pending" ? (
            <Card>
              <CardHeader>
                <CardTitle>Consentimiento requerido</CardTitle>
                <CardDescription>El paciente no tiene un consentimiento vigente. Regístrelo antes de tomar imágenes.</CardDescription>
              </CardHeader>
              <CardContent>
                {can(role, "consent.record") ? (
                  <Button asChild size="lg">
                    <Link href={`/patients/${p.id}/consent?screening=${s.id}`}>
                      <ShieldCheck aria-hidden="true" /> Registrar consentimiento
                    </Link>
                  </Button>
                ) : null}
              </CardContent>
            </Card>
          ) : null}

          {/* Paso 3: imágenes */}
          {["images_pending", "ready_for_analysis", "analysis_failed"].includes(s.status) ? (
            <Card>
              <CardHeader>
                <CardTitle>Imágenes de fondo de ojo</CardTitle>
                <CardDescription>
                  Cargue una imagen de cada ojo (JPG o PNG, hasta 15 MB). Se eliminan los metadatos y se calcula una huella de integridad.
                  Para la demostración puede usar las{" "}
                  <a className="font-semibold text-primary underline" href="/demo-images/fondo-od-demo.jpg" download>
                    imágenes sintéticas OD
                  </a>{" "}
                  y{" "}
                  <a className="font-semibold text-primary underline" href="/demo-images/fondo-oi-demo.jpg" download>
                    OI
                  </a>
                  .
                </CardDescription>
              </CardHeader>
              <CardContent className="grid gap-4 md:grid-cols-2">
                <EyeUploader screeningId={s.id} eye="right" current={current("right")} canUpload={canCapture && s.status !== "analysis_failed"} />
                <EyeUploader screeningId={s.id} eye="left" current={current("left")} canUpload={canCapture && s.status !== "analysis_failed"} />
              </CardContent>
            </Card>
          ) : null}

          {/* Paso 4: análisis */}
          {s.status === "ready_for_analysis" && canCapture ? (
            <Card>
              <CardHeader>
                <CardTitle>Enviar a análisis</CardTitle>
                <CardDescription>
                  Se enviarán solo las imágenes y un identificador interno. No se envían nombre ni expediente.
                  {isMock ? " Proveedor activo: SIMULADO (no clínico). No analiza las imágenes: el resultado lo determina el escenario que escoja." : ""}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <AnalysisLauncher screeningId={s.id} isMock={isMock} retry={false} />
              </CardContent>
            </Card>
          ) : null}
          {s.status === "analysis_in_progress" ? (
            <Card>
              <CardContent className="pt-5">
                <AnalysisPoller />
              </CardContent>
            </Card>
          ) : null}
          {s.status === "analysis_failed" ? (
            <Card>
              <CardHeader>
                <CardTitle>El análisis no se completó</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                <Alert tone="danger" data-testid="analysis-error">
                  {s.last_error ?? "El proveedor no pudo procesar el estudio."} Intento {s.analysis_attempts}. Puede reintentar sin duplicar el envío, o repetir imágenes.
                </Alert>
                {canCapture ? (
                  <>
                    <AnalysisLauncher screeningId={s.id} isMock={isMock} retry />
                    <div className="flex flex-wrap gap-2">
                      {(["right", "left"] as const).map((eye) => (
                        <ActionForm key={eye} action={requestRetake}>
                          <input type="hidden" name="screening_id" value={s.id} />
                          <input type="hidden" name="eye" value={eye} />
                          <SubmitButton variant="outline">Repetir {EYE_LABELS[eye].toLowerCase()}</SubmitButton>
                        </ActionForm>
                      ))}
                    </div>
                  </>
                ) : null}
              </CardContent>
            </Card>
          ) : null}

          {/* Paso 5: resultado de IA (inmutable) */}
          {ai ? (
            <Card data-testid="ai-result">
              <CardHeader>
                <CardTitle>Resultado del cernimiento asistido por IA</CardTitle>
                <CardDescription>Resultado original del proveedor. No se puede modificar; la revisión clínica se registra por separado.</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                {ai.is_simulated ? (
                  <Alert tone="warning">
                    <AlertTitle>Resultado SIMULADO</AlertTitle>
                    <AlertDescription>
                      Generado por el proveedor de demostración, que <strong>no analiza el contenido de las imágenes</strong>. El resultado
                      depende del escenario escogido al enviar el estudio. No tiene validez clínica.
                    </AlertDescription>
                  </Alert>
                ) : null}
                <Alert tone={resultTone(ai.overall_result) === "danger" ? "attention" : resultTone(ai.overall_result)}>
                  <AlertTitle className="text-lg" data-result={ai.overall_result}>
                    {RESULT_LABELS[ai.overall_result].title}
                  </AlertTitle>
                  <AlertDescription>
                    <p>{RESULT_LABELS[ai.overall_result].description}</p>
                    <p className="mt-2">
                      <strong>Próximos pasos:</strong> {RESULT_LABELS[ai.overall_result].nextSteps}
                    </p>
                  </AlertDescription>
                </Alert>
                <div className="grid gap-3 sm:grid-cols-2">
                  {(["right", "left"] as const).map((eye) => {
                    const r = eye === "right" ? ai.right_eye_result : ai.left_eye_result;
                    const q = eye === "right" ? ai.right_eye_quality : ai.left_eye_quality;
                    const img = images?.find((i) => i.eye === eye && i.created_at <= ai.created_at && (i.is_current || i.superseded_at! >= ai.created_at));
                    return (
                      <div key={eye} className="rounded-lg border border-border p-3">
                        <p className="font-semibold">{EYE_LABELS[eye]}</p>
                        {img ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={`/api/images/${img.id}`} alt={`Imagen analizada, ${EYE_LABELS[eye]}`} className="my-2 aspect-square w-full rounded-md bg-black object-contain" loading="lazy" />
                        ) : null}
                        <div className="flex flex-wrap gap-2">
                          {r ? <ResultBadge result={r} /> : null}
                          <span className="text-sm">Calidad: {q ? QUALITY_LABELS[q] : "—"}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
                <dl className="grid grid-cols-1 gap-x-4 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
                  <dt className="font-semibold">Recomendación operativa</dt>
                  <dd>{ai.operational_recommendation}</dd>
                  <dt className="font-semibold">Proveedor</dt>
                  <dd>{ai.provider}{ai.is_simulated ? " (simulado)" : ""}</dd>
                  <dt className="font-semibold">Versión del modelo</dt>
                  <dd>{ai.model_version}</dd>
                  <dt className="font-semibold">Fecha del análisis</dt>
                  <dd>{formatDateTime(ai.analyzed_at)}</dd>
                  <dt className="font-semibold">Identificador externo</dt>
                  <dd className="break-all">{ai.external_study_id}</dd>
                  <dt className="font-semibold">Limitaciones</dt>
                  <dd>{ai.limitations}</dd>
                </dl>
                <p className="flex items-start gap-2 text-sm text-muted-foreground">
                  <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                  Herramienta de cernimiento. No es un diagnóstico médico definitivo ni sustituye la evaluación de un profesional de la salud.
                </p>
                {assessments && assessments.length > 1 ? (
                  <details>
                    <summary className="min-h-11 cursor-pointer py-2 font-semibold">Análisis anteriores ({assessments.length - 1})</summary>
                    <ul className="flex flex-col gap-1 text-sm">
                      {assessments.slice(1).map((a) => (
                        <li key={a.id}>
                          {formatDateTime(a.analyzed_at)} · {RESULT_LABELS[a.overall_result].title} · {a.provider} {a.model_version}
                        </li>
                      ))}
                    </ul>
                  </details>
                ) : null}
              </CardContent>
            </Card>
          ) : null}

          {/* No evaluable: repetición */}
          {s.status === "clinical_review_pending" && ai?.overall_result === "ungradable" && canCapture ? (
            <Card>
              <CardHeader>
                <CardTitle>Repetir imágenes</CardTitle>
                <CardDescription>Las imágenes no fueron evaluables. Seleccione el ojo a repetir; el estudio volverá a la etapa de imágenes.</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-2">
                {(["right", "left"] as const).map((eye) => (
                  <ActionForm key={eye} action={requestRetake}>
                    <input type="hidden" name="screening_id" value={s.id} />
                    <input type="hidden" name="eye" value={eye} />
                    <input type="hidden" name="reason" value="Resultado no evaluable" />
                    <SubmitButton variant="secondary" data-testid={`retake-${eye}`}>
                      Repetir {EYE_LABELS[eye].toLowerCase()}
                    </SubmitButton>
                  </ActionForm>
                ))}
              </CardContent>
            </Card>
          ) : null}

          {/* Revisión clínica */}
          {ai ? (
            <Card data-testid="clinical-review">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Stethoscope className="size-5" aria-hidden="true" /> Revisión clínica
                </CardTitle>
                <CardDescription>Decisión del profesional de salud. Se guarda separada del resultado de IA.</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                {reviews?.length ? (
                  <ul className="flex flex-col gap-2">
                    {reviews.map((r) => (
                      <li key={r.id} className="rounded-lg border border-border p-3">
                        <p className="font-semibold">{DECISION_LABELS[r.decision]}</p>
                        <p className="text-sm">
                          {nameOf(r.reviewer_id)} · {formatDateTime(r.reviewed_at)}
                        </p>
                        {r.observations ? <p className="mt-1">{r.observations}</p> : null}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>Pendiente de revisión clínica.</p>
                )}
                {(s.status === "clinical_review_pending" || s.status === "result_available") && can(role, "screenings.review") ? (
                  <ActionForm action={submitReview} className="flex flex-col gap-3 rounded-lg border-2 border-primary/30 p-3">
                    <input type="hidden" name="screening_id" value={s.id} />
                    <fieldset className="flex flex-col gap-2">
                      <legend className="mb-1 font-semibold">Decisión</legend>
                      {(Object.entries(DECISION_LABELS) as [keyof typeof DECISION_LABELS, string][]).map(([k, l]) => (
                        <label key={k} className="flex min-h-11 items-center gap-3 rounded-md border border-border px-3">
                          <input
                            type="radio"
                            name="decision"
                            value={k}
                            required
                            className="size-5"
                            defaultChecked={
                              (k === "no_referral_needed" && ai.overall_result === "no_referable_dr_detected") ||
                              (k === "refer_routine" && ai.overall_result === "referable_dr_detected") ||
                              (k === "refer_urgent" && ai.overall_result === "vision_threatening_dr_suspected") ||
                              (k === "repeat_imaging" && ai.overall_result === "ungradable")
                            }
                          />
                          {l}
                        </label>
                      ))}
                    </fieldset>
                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor="observations">Observaciones clínicas</Label>
                      <Textarea id="observations" name="observations" maxLength={4000} aria-describedby="obs-hint" />
                      <p id="obs-hint" className="text-sm text-muted-foreground">
                        Obligatorias si decide no referir un resultado positivo o no evaluable. No incluya indicaciones de medicamentos.
                      </p>
                    </div>
                    <SubmitButton size="lg" pendingText="Registrando…">Registrar revisión</SubmitButton>
                  </ActionForm>
                ) : null}
              </CardContent>
            </Card>
          ) : null}

          {/* Referido */}
          {ai && can(role, "referrals.view") && (isPositive(ai.overall_result) || ai.overall_result === "ungradable" || referrals?.length) ? (
            <Card data-testid="referral-section">
              <CardHeader>
                <CardTitle>Referido</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                {referrals?.map((r) => (
                  <div key={r.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-border p-3">
                    <ReferralStatusBadge status={r.status} />
                    <span>{PRIORITY_LABELS[r.priority]}</span>
                    <span>· {r.referral_providers?.name ?? "Proveedor por asignar"}</span>
                    <Link className="ml-auto font-semibold text-primary underline underline-offset-4" href={`/referrals/${r.id}`}>
                      Ver seguimiento
                    </Link>
                  </div>
                ))}
                {can(role, "referrals.manage") && ["clinical_review_pending", "referral_required", "follow_up_in_progress"].includes(s.status) ? (
                  <ActionForm action={createReferral} className="grid gap-3 sm:grid-cols-2">
                    <input type="hidden" name="screening_id" value={s.id} />
                    <p className="sm:col-span-2 font-semibold">{openReferral ? "Asignar proveedor al referido" : "Crear referido"}</p>
                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor="provider_id">Proveedor</Label>
                      <NativeSelect id="provider_id" name="provider_id" required defaultValue={openReferral?.referral_provider_id ?? ""}>
                        <option value="">Seleccione…</option>
                        {providers?.map((pr) => (
                          <option key={pr.id} value={pr.id}>
                            {pr.name} · {SPECIALTY_LABELS[pr.specialty]}{pr.municipality ? ` · ${pr.municipality}` : ""}
                          </option>
                        ))}
                      </NativeSelect>
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor="priority">Prioridad</Label>
                      <NativeSelect id="priority" name="priority" defaultValue={openReferral?.priority ?? (ai.overall_result === "vision_threatening_dr_suspected" ? "urgent" : "priority")}>
                        {Object.entries(PRIORITY_LABELS).map(([k, l]) => (
                          <option key={k} value={k}>{l}</option>
                        ))}
                      </NativeSelect>
                    </div>
                    <div className="flex flex-col gap-1.5 sm:col-span-2">
                      <Label htmlFor="reason">Motivo</Label>
                      <Input id="reason" name="reason" required defaultValue={openReferral?.reason ?? "Cernimiento asistido por IA sugiere evaluación especializada."} />
                    </div>
                    <div className="sm:col-span-2">
                      <SubmitButton>{openReferral ? "Guardar y abrir referido" : "Crear referido"}</SubmitButton>
                    </div>
                  </ActionForm>
                ) : null}
                {s.status === "clinical_review_pending" ? (
                  <p className="text-sm text-muted-foreground">El contacto con el paciente y la cita se habilitan después de la revisión clínica.</p>
                ) : null}
              </CardContent>
            </Card>
          ) : null}
        </div>

        <aside className="flex flex-col gap-4" aria-label="Información del estudio">
          <Card>
            <CardHeader>
              <CardTitle>Paciente</CardTitle>
            </CardHeader>
            <CardContent className="text-sm">
              <Link href={`/patients/${p.id}`} className="font-semibold text-primary underline underline-offset-4">
                {p.first_name} {p.last_name}
              </Link>
              <p>{formatDate(p.date_of_birth)} · {p.municipality}</p>
              <p>Expediente: {p.medical_record_number ?? "—"}</p>
              <p className="mt-2">
                Consentimiento:{" "}
                {s.consents ? `${s.consents.status === "granted" ? "vigente" : "retirado"} (${s.consents.document_version})` : "pendiente"}
              </p>
              <p>Cámara: {[s.camera_model, s.camera_serial].filter(Boolean).join(" · ") || "No registrada"}</p>
              <p>Identidad verificada: {s.identity_verified_at ? formatDateTime(s.identity_verified_at) : "No"}</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Historial del estudio</CardTitle>
              <CardDescription>Registro inmutable de cambios de estado.</CardDescription>
            </CardHeader>
            <CardContent>
              <ol className="flex flex-col gap-2 text-sm" data-testid="transition-history">
                {transitions?.map((t) => (
                  <li key={t.id} className="border-l-2 border-primary/40 pl-3">
                    <p className="font-semibold">
                      {t.from_status ? `${STATUS_LABELS[t.from_status]} → ` : ""}
                      {STATUS_LABELS[t.to_status]}
                    </p>
                    <p className="text-muted-foreground">
                      {formatDateTime(t.created_at)} · {nameOf(t.actor_id)}
                    </p>
                    {t.reason ? <p>{t.reason}</p> : null}
                  </li>
                ))}
              </ol>
              {images && images.some((i) => !i.is_current) ? (
                <details className="mt-3 text-sm">
                  <summary className="min-h-11 cursor-pointer py-2 font-semibold">Imágenes reemplazadas ({images.filter((i) => !i.is_current).length})</summary>
                  <ul>
                    {images.filter((i) => !i.is_current).map((i) => (
                      <li key={i.id}>
                        {EYE_LABELS[i.eye]} · {formatDateTime(i.created_at)} · {i.superseded_reason}
                      </li>
                    ))}
                  </ul>
                </details>
              ) : null}
            </CardContent>
          </Card>

          {can(role, "screenings.cancel") && ["draft", "consent_pending", "images_pending", "ready_for_analysis", "analysis_failed"].includes(s.status) ? (
            <Card>
              <CardHeader>
                <CardTitle>Cancelar estudio</CardTitle>
              </CardHeader>
              <CardContent>
                <ActionForm action={cancelScreening} confirm="¿Cancelar este estudio? No se borra el historial." className="flex flex-col gap-2">
                  <input type="hidden" name="screening_id" value={s.id} />
                  <Label htmlFor="cancel-reason">Motivo</Label>
                  <Input id="cancel-reason" name="reason" required minLength={5} />
                  <SubmitButton variant="destructive">Cancelar estudio</SubmitButton>
                </ActionForm>
              </CardContent>
            </Card>
          ) : null}
        </aside>
      </div>
    </>
  );
}
