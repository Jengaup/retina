import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Pencil, ShieldCheck, Camera } from "lucide-react";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { logSensitiveAccess } from "@/lib/audit";
import { can } from "@/lib/domain/permissions";
import { CONTACT_METHOD_LABELS, LANGUAGE_LABELS, SEX_LABELS } from "@/lib/domain/labels";
import { PageHeader, EmptyState } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input, NativeSelect } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { StatusBadge, ResultBadge, ReferralStatusBadge } from "@/components/status-badge";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/submit-button";
import { ageFrom, formatDate, formatDateTime, todayISO } from "@/lib/utils";
import { startScreening, withdrawConsent } from "../actions";

export const metadata: Metadata = { title: "Paciente" };

export default async function PatientPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireSession();
  const role = ctx.active.role;
  const supabase = await createClient();

  const { data: p } = await supabase
    .from("patients")
    .select("*")
    .eq("id", id)
    .eq("organization_id", ctx.active.organization_id)
    .maybeSingle();
  if (!p) notFound();

  await logSensitiveAccess(supabase, { organizationId: p.organization_id, action: "view.patient", entityType: "patients", entityId: p.id });

  const [{ data: consents }, { data: contacts }, { data: screenings }, { data: referrals }, { data: locations }, { data: assignments }] = await Promise.all([
    supabase.from("consents").select("*").eq("patient_id", id).order("obtained_at", { ascending: false }),
    supabase.from("patient_contacts").select("*").eq("patient_id", id).is("deleted_at", null),
    supabase
      .from("screenings")
      .select("id, status, created_at, locations(name), ai_assessments(overall_result, analyzed_at, created_at)")
      .eq("patient_id", id)
      .order("created_at", { ascending: false }),
    can(role, "referrals.view")
      ? supabase.from("referrals").select("id, status, priority, created_at, referral_providers(name)").eq("patient_id", id).order("created_at", { ascending: false })
      : Promise.resolve({ data: [] as never[] }),
    supabase.from("locations").select("id, name").eq("organization_id", p.organization_id).is("deleted_at", null).order("name"),
    supabase
      .from("screening_assignments")
      .select("screening_event_id, screening_events(name, event_date, location_id)")
      .eq("patient_id", id)
      .neq("status", "cancelled"),
  ]);

  const activeConsent = consents?.find((c) => c.status === "granted");
  const lastEvaluated = screenings
    ?.flatMap((s) => s.ai_assessments)
    .filter((a) => a.overall_result !== "ungradable")
    .sort((a, b) => b.analyzed_at.localeCompare(a.analyzed_at))[0];
  const lastExam = [p.last_retinal_exam_date, lastEvaluated?.analyzed_at?.slice(0, 10)].filter(Boolean).sort().pop() as string | undefined;
  const dueSoon = !lastExam || new Date(lastExam) < new Date(Date.now() - 365 * 86400000);
  const openScreening = screenings?.find((s) => !["completed", "cancelled", "clinical_review_pending", "referral_required", "follow_up_in_progress", "result_available"].includes(s.status));
  const todayEvent = assignments?.find((a) => a.screening_events && a.screening_events.event_date === todayISO());

  return (
    <>
      <PageHeader
        title={`${p.first_name} ${p.last_name}`}
        description={`${formatDate(p.date_of_birth)} · ${ageFrom(p.date_of_birth)} años · Exp. ${p.medical_record_number ?? "—"}`}
        actions={
          can(role, "patients.edit") ? (
            <Button asChild variant="outline">
              <Link href={`/patients/${p.id}/edit`}>
                <Pencil aria-hidden="true" /> Editar
              </Link>
            </Button>
          ) : null
        }
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="flex flex-col gap-4 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle>Examen anual de retina</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-wrap items-center gap-3">
              {dueSoon ? <Badge tone="warning">Pendiente de examen anual</Badge> : <Badge tone="success">Al día</Badge>}
              <span>Último examen conocido: {lastExam ? formatDate(lastExam) : "sin registro"}</span>
              {!p.diabetes_confirmed ? <Badge tone="neutral">Diabetes no confirmada</Badge> : null}
            </CardContent>
          </Card>

          {can(role, "screenings.capture") ? (
            <Card>
              <CardHeader>
                <CardTitle>Cernimiento</CardTitle>
              </CardHeader>
              <CardContent>
                {openScreening ? (
                  <div className="flex flex-wrap items-center gap-3">
                    <StatusBadge status={openScreening.status} />
                    <Button asChild size="lg">
                      <Link href={`/screenings/${openScreening.id}`}>
                        <Camera aria-hidden="true" /> Continuar estudio en curso
                      </Link>
                    </Button>
                  </div>
                ) : !p.diabetes_confirmed ? (
                  <p>Para iniciar un cernimiento se requiere diagnóstico de diabetes confirmado.</p>
                ) : (
                  <ActionForm action={startScreening} className="grid gap-3 sm:grid-cols-2">
                    <input type="hidden" name="patient_id" value={p.id} />
                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor="location_id">Lugar del cernimiento</Label>
                      <NativeSelect id="location_id" name="location_id" defaultValue={todayEvent?.screening_events?.location_id ?? ctx.active.default_location_id ?? locations?.[0]?.id} required>
                        {locations?.map((l) => (
                          <option key={l.id} value={l.id}>{l.name}</option>
                        ))}
                      </NativeSelect>
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor="screening_event_id">Jornada</Label>
                      <NativeSelect id="screening_event_id" name="screening_event_id" defaultValue={todayEvent?.screening_event_id ?? ""}>
                        <option value="">Sin jornada (cernimiento en clínica)</option>
                        {assignments?.map((a) => (
                          <option key={a.screening_event_id} value={a.screening_event_id}>
                            {a.screening_events?.name} · {formatDate(a.screening_events?.event_date)}
                          </option>
                        ))}
                      </NativeSelect>
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor="camera_model">Cámara de fondo de ojo (modelo)</Label>
                      <Input id="camera_model" name="camera_model" placeholder="Ej. modelo de la cámara" />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor="camera_serial">Número de serie de la cámara</Label>
                      <Input id="camera_serial" name="camera_serial" />
                    </div>
                    <div className="sm:col-span-2">
                      <SubmitButton size="lg" pendingText="Creando estudio…">
                        <Camera aria-hidden="true" /> Iniciar cernimiento
                      </SubmitButton>
                    </div>
                  </ActionForm>
                )}
              </CardContent>
            </Card>
          ) : null}

          <Card>
            <CardHeader>
              <CardTitle>Historial de estudios</CardTitle>
            </CardHeader>
            <CardContent>
              {screenings?.length ? (
                <ul className="divide-y divide-border">
                  {screenings.map((s) => {
                    const ai = [...s.ai_assessments].sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
                    return (
                      <li key={s.id} className="flex flex-wrap items-center gap-2 py-3">
                        <Link href={`/screenings/${s.id}`} className="font-semibold text-primary underline underline-offset-4">
                          {formatDateTime(s.created_at)}
                        </Link>
                        <span className="text-sm text-muted-foreground">{s.locations?.name}</span>
                        <span className="ml-auto flex flex-wrap gap-2">
                          <StatusBadge status={s.status} />
                          {ai ? <ResultBadge result={ai.overall_result} /> : null}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <EmptyState title="Sin estudios" description="Este paciente no tiene cernimientos registrados." />
              )}
            </CardContent>
          </Card>

          {can(role, "referrals.view") && referrals && referrals.length > 0 ? (
            <Card>
              <CardHeader>
                <CardTitle>Referidos</CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="divide-y divide-border">
                  {referrals.map((r) => (
                    <li key={r.id} className="flex flex-wrap items-center gap-2 py-3">
                      <Link href={`/referrals/${r.id}`} className="font-semibold text-primary underline underline-offset-4">
                        {formatDate(r.created_at)} · {r.referral_providers?.name ?? "Proveedor por asignar"}
                      </Link>
                      <span className="ml-auto">
                        <ReferralStatusBadge status={r.status} />
                      </span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          ) : null}
        </div>

        <div className="flex flex-col gap-4">
          <Card>
            <CardHeader>
              <CardTitle>Datos del paciente</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-2 text-sm">
                <dt className="font-semibold">Teléfono</dt>
                <dd>{p.phone ?? "—"}</dd>
                <dt className="font-semibold">Contacto preferido</dt>
                <dd>{CONTACT_METHOD_LABELS[p.preferred_contact_method]}</dd>
                <dt className="font-semibold">Municipio</dt>
                <dd>{p.municipality}</dd>
                <dt className="font-semibold">Idioma</dt>
                <dd>{LANGUAGE_LABELS[p.preferred_language]}</dd>
                <dt className="font-semibold">Sexo registrado</dt>
                <dd>{p.sex ? SEX_LABELS[p.sex] : "No indicado"}</dd>
                <dt className="font-semibold">Clínica primaria</dt>
                <dd>{locations?.find((l) => l.id === p.primary_location_id)?.name ?? "—"}</dd>
                <dt className="font-semibold">Transporte</dt>
                <dd>{p.needs_transport ? "Necesita asistencia" : "No"}</dd>
              </dl>
              {contacts?.length ? (
                <div className="mt-3 border-t border-border pt-3 text-sm">
                  <p className="font-semibold">Personas autorizadas</p>
                  <ul>
                    {contacts.map((c) => (
                      <li key={c.id}>
                        {c.full_name} {c.relationship ? `(${c.relationship})` : ""} · {c.phone ?? "—"}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Consentimiento</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              {activeConsent ? (
                <Badge tone="success" data-testid="consent-active">
                  <ShieldCheck aria-hidden="true" /> Vigente desde {formatDate(activeConsent.obtained_at)}
                </Badge>
              ) : (
                <Badge tone="warning">Sin consentimiento vigente</Badge>
              )}
              {can(role, "consent.record") && !activeConsent ? (
                <Button asChild variant="secondary">
                  <Link href={`/patients/${p.id}/consent`}>Registrar consentimiento</Link>
                </Button>
              ) : null}
              {consents?.length ? (
                <ul className="flex flex-col gap-2 text-sm">
                  {consents.map((c) => (
                    <li key={c.id} className="rounded-md border border-border p-2">
                      <p>
                        <strong>{c.status === "granted" ? "Otorgado" : "Retirado"}</strong> · versión {c.document_version} · {formatDateTime(c.obtained_at)}
                      </p>
                      <p>Firmó: {c.signed_name} · Recordatorios: {c.accepts_reminders ? "Sí" : "No"}</p>
                      {c.withdrawn_at ? <p>Retirado {formatDateTime(c.withdrawn_at)}: {c.withdrawal_reason}</p> : null}
                      {c.status === "granted" && can(role, "consent.withdraw") ? (
                        <details className="mt-2">
                          <summary className="min-h-11 cursor-pointer py-2 font-semibold text-destructive">Retirar consentimiento</summary>
                          <ActionForm action={withdrawConsent} confirm="¿Confirma que el paciente retira su consentimiento? Los estudios no analizados se cancelarán." className="flex flex-col gap-2">
                            <input type="hidden" name="consent_id" value={c.id} />
                            <input type="hidden" name="patient_id" value={p.id} />
                            <Label htmlFor={`reason-${c.id}`}>Motivo</Label>
                            <Input id={`reason-${c.id}`} name="reason" required minLength={5} />
                            <SubmitButton variant="destructive">Confirmar retiro</SubmitButton>
                          </ActionForm>
                        </details>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : null}
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}
