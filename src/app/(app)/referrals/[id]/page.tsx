import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { logSensitiveAccess } from "@/lib/audit";
import { can } from "@/lib/domain/permissions";
import {
  APPOINTMENT_STATUS_LABELS,
  CONTACT_METHOD_LABELS,
  FOLLOW_UP_OUTCOME_LABELS,
  PRIORITY_LABELS,
  REFERRAL_STATUS_LABELS,
  SPECIALTY_LABELS,
} from "@/lib/domain/labels";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ReferralStatusBadge, StatusBadge } from "@/components/status-badge";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/submit-button";
import { formatDate, formatDateTime } from "@/lib/utils";
import { getMembersWithNames } from "@/lib/members";
import {
  closeReferralAction,
  completeReferralAction,
  logFollowUpAction,
  scheduleAppointmentAction,
  updateAppointmentAction,
  updateReferralAction,
} from "../actions";

export const metadata: Metadata = { title: "Referido" };

export default async function ReferralPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requirePermission("referrals.view");
  const manage = can(ctx.active.role, "referrals.manage");
  const supabase = await createClient();
  const { data: r } = await supabase
    .from("referrals")
    .select("*, patients(id, first_name, last_name, date_of_birth, phone, preferred_contact_method, needs_transport), screenings(id, status), referral_providers(name, specialty, phone, address, municipality)")
    .eq("id", id)
    .eq("organization_id", ctx.active.organization_id)
    .maybeSingle();
  if (!r || !r.patients || !r.screenings) notFound();

  await logSensitiveAccess(supabase, { organizationId: r.organization_id, action: "view.referral", entityType: "referrals", entityId: r.id });

  const [{ data: attempts }, { data: appts }, { data: providers }, members, { data: contacts }] = await Promise.all([
    supabase.from("follow_up_attempts").select("*").eq("referral_id", id).order("attempted_at", { ascending: false }),
    supabase.from("appointments").select("*, referral_providers(name)").eq("referral_id", id).order("scheduled_for", { ascending: false }),
    supabase.from("referral_providers").select("id, name, specialty, municipality").eq("organization_id", r.organization_id).eq("active", true).order("name"),
    getMembersWithNames(supabase, r.organization_id, undefined, false),
    supabase.from("patient_contacts").select("full_name, relationship, phone").eq("patient_id", r.patient_id).is("deleted_at", null),
  ]);
  const nameOf = (uid: string | null) => members.find((m) => m.user_id === uid)?.full_name ?? "Usuario";
  const isOpen = ["pending", "contacting", "scheduled"].includes(r.status);
  const reviewed = ["referral_required", "follow_up_in_progress"].includes(r.screenings.status);
  const scheduled = appts?.find((a) => a.status === "scheduled");
  const completedAppt = appts?.some((a) => a.status === "completed");
  const p = r.patients;

  return (
    <>
      <PageHeader
        title={`Referido: ${p.first_name} ${p.last_name}`}
        description={`Solicitado ${formatDate(r.requested_at)}${r.due_by ? ` · Meta: ${formatDate(r.due_by)}` : ""}`}
        actions={<ReferralStatusBadge status={r.status} />}
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="flex flex-col gap-4 lg:col-span-2">
          {isOpen && !reviewed ? (
            <Alert tone="warning">El estudio está pendiente de revisión clínica. El contacto y las citas se habilitan cuando el revisor confirme el referido.</Alert>
          ) : null}

          <Card>
            <CardHeader>
              <CardTitle>Detalles</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
                <dt className="font-semibold">Motivo</dt>
                <dd>{r.reason}</dd>
                <dt className="font-semibold">Prioridad</dt>
                <dd>{PRIORITY_LABELS[r.priority]}</dd>
                <dt className="font-semibold">Proveedor</dt>
                <dd>
                  {r.referral_providers
                    ? `${r.referral_providers.name} · ${SPECIALTY_LABELS[r.referral_providers.specialty]} · ${r.referral_providers.phone ?? ""}`
                    : "Por asignar"}
                </dd>
                <dt className="font-semibold">Estudio</dt>
                <dd className="flex items-center gap-2">
                  <Link href={`/screenings/${r.screenings.id}`} className="font-semibold text-primary underline underline-offset-4">Ver estudio</Link>
                  <StatusBadge status={r.screenings.status} />
                </dd>
                {r.closed_at ? (
                  <>
                    <dt className="font-semibold">Cerrado</dt>
                    <dd>
                      {formatDateTime(r.closed_at)} por {nameOf(r.closed_by)} · {REFERRAL_STATUS_LABELS[r.status]}
                    </dd>
                  </>
                ) : null}
                {r.closure_reason ? (
                  <>
                    <dt className="font-semibold">Justificación</dt>
                    <dd>{r.closure_reason}</dd>
                  </>
                ) : null}
                {r.outcome_notes ? (
                  <>
                    <dt className="font-semibold">Resultado del referido</dt>
                    <dd>{r.outcome_notes}</dd>
                  </>
                ) : null}
              </dl>
              {manage && isOpen ? (
                <ActionForm action={updateReferralAction} className="grid gap-3 border-t border-border pt-3 sm:grid-cols-3">
                  <input type="hidden" name="referral_id" value={r.id} />
                  <div className="flex flex-col gap-1.5 sm:col-span-3">
                    <Label htmlFor="provider_id">Proveedor</Label>
                    <NativeSelect id="provider_id" name="provider_id" required defaultValue={r.referral_provider_id ?? ""}>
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
                    <NativeSelect id="priority" name="priority" defaultValue={r.priority}>
                      {Object.entries(PRIORITY_LABELS).map(([k, l]) => (
                        <option key={k} value={k}>{l}</option>
                      ))}
                    </NativeSelect>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="due_by">Fecha meta</Label>
                    <Input id="due_by" name="due_by" type="date" defaultValue={r.due_by ?? ""} />
                  </div>
                  <div className="flex items-end">
                    <SubmitButton variant="secondary">Guardar</SubmitButton>
                  </div>
                </ActionForm>
              ) : null}
            </CardContent>
          </Card>

          <Card data-testid="follow-ups">
            <CardHeader>
              <CardTitle>Intentos de contacto ({attempts?.length ?? 0})</CardTitle>
              <CardDescription>Registro inmutable.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              {manage && isOpen && reviewed ? (
                <ActionForm action={logFollowUpAction} className="grid gap-3 rounded-lg border-2 border-primary/30 p-3 sm:grid-cols-2" resetOnSuccess>
                  <input type="hidden" name="referral_id" value={r.id} />
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="method">Método</Label>
                    <NativeSelect id="method" name="method" defaultValue={p.preferred_contact_method}>
                      {Object.entries(CONTACT_METHOD_LABELS).map(([k, l]) => (
                        <option key={k} value={k}>{l}</option>
                      ))}
                    </NativeSelect>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="outcome">Resultado</Label>
                    <NativeSelect id="outcome" name="outcome" required defaultValue="">
                      <option value="" disabled>Seleccione…</option>
                      {Object.entries(FOLLOW_UP_OUTCOME_LABELS).map(([k, l]) => (
                        <option key={k} value={k}>{l}</option>
                      ))}
                    </NativeSelect>
                  </div>
                  <div className="flex flex-col gap-1.5 sm:col-span-2">
                    <Label htmlFor="notes">Notas (sin información clínica innecesaria)</Label>
                    <Textarea id="notes" name="notes" maxLength={2000} className="min-h-16" />
                  </div>
                  <div className="sm:col-span-2">
                    <SubmitButton>Registrar intento</SubmitButton>
                  </div>
                </ActionForm>
              ) : null}
              <ul className="flex flex-col gap-2 text-sm">
                {attempts?.map((a) => (
                  <li key={a.id} className="rounded-md border border-border p-2">
                    <p className="font-semibold">
                      {FOLLOW_UP_OUTCOME_LABELS[a.outcome]} · {CONTACT_METHOD_LABELS[a.method]}
                    </p>
                    <p className="text-muted-foreground">
                      {formatDateTime(a.attempted_at)} · {nameOf(a.attempted_by)}
                    </p>
                    {a.notes ? <p>{a.notes}</p> : null}
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>

          <Card data-testid="appointments">
            <CardHeader>
              <CardTitle>Citas</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              {manage && isOpen && reviewed ? (
                <ActionForm action={scheduleAppointmentAction} className="grid gap-3 rounded-lg border-2 border-primary/30 p-3 sm:grid-cols-2" resetOnSuccess>
                  <input type="hidden" name="referral_id" value={r.id} />
                  <p className="font-semibold sm:col-span-2">{scheduled ? "Reprogramar cita" : "Programar cita"}</p>
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="appt-provider">Proveedor</Label>
                    <NativeSelect id="appt-provider" name="provider_id" required defaultValue={r.referral_provider_id ?? ""}>
                      <option value="">Seleccione…</option>
                      {providers?.map((pr) => (
                        <option key={pr.id} value={pr.id}>{pr.name}</option>
                      ))}
                    </NativeSelect>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="scheduled_for">Fecha y hora</Label>
                    <Input id="scheduled_for" name="scheduled_for" type="datetime-local" required />
                  </div>
                  <label className="flex min-h-11 items-center gap-3 font-semibold sm:col-span-2">
                    <input type="checkbox" name="transport_arranged" className="size-6" defaultChecked={p.needs_transport} /> Transporte coordinado
                  </label>
                  <div className="flex flex-col gap-1.5 sm:col-span-2">
                    <Label htmlFor="appt-notes">Notas</Label>
                    <Input id="appt-notes" name="notes" maxLength={2000} />
                  </div>
                  <div className="sm:col-span-2">
                    <SubmitButton>Guardar cita</SubmitButton>
                  </div>
                </ActionForm>
              ) : null}
              <ul className="flex flex-col gap-2 text-sm">
                {appts?.map((a) => (
                  <li key={a.id} className="rounded-md border border-border p-2">
                    <p className="font-semibold">
                      {formatDateTime(a.scheduled_for)} · {a.referral_providers?.name} · {APPOINTMENT_STATUS_LABELS[a.status]}
                    </p>
                    <p>Transporte: {a.transport_arranged ? "coordinado" : "no"}{a.notes ? ` · ${a.notes}` : ""}</p>
                    {manage && a.status === "scheduled" ? (
                      <ActionForm action={updateAppointmentAction} className="mt-2 flex flex-wrap items-end gap-2">
                        <input type="hidden" name="appointment_id" value={a.id} />
                        <input type="hidden" name="referral_id" value={r.id} />
                        <label className="sr-only" htmlFor={`as-${a.id}`}>Resultado de la cita</label>
                        <NativeSelect id={`as-${a.id}`} name="status" defaultValue="completed" className="w-auto">
                          <option value="completed">Completada</option>
                          <option value="no_show">No asistió</option>
                          <option value="cancelled">Cancelada</option>
                        </NativeSelect>
                        <SubmitButton size="sm" variant="secondary">Registrar resultado de la cita</SubmitButton>
                      </ActionForm>
                    ) : null}
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>

          {manage && isOpen ? (
            <Card>
              <CardHeader>
                <CardTitle>Cerrar el caso</CardTitle>
                <CardDescription>El cierre conserva todo el historial.</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-4 md:grid-cols-2">
                <ActionForm action={completeReferralAction} className="flex flex-col gap-2 rounded-lg border border-border p-3">
                  <input type="hidden" name="referral_id" value={r.id} />
                  <p className="font-semibold">Evaluación especializada completada</p>
                  {!completedAppt ? <p className="text-sm text-muted-foreground">Primero registre la cita como completada.</p> : null}
                  <Label htmlFor="outcome_notes">Resultado del referido (resumen administrativo)</Label>
                  <Textarea id="outcome_notes" name="outcome_notes" maxLength={4000} className="min-h-16" />
                  <SubmitButton disabled={!completedAppt}>Marcar evaluación completada</SubmitButton>
                </ActionForm>
                <ActionForm action={closeReferralAction} confirm="¿Cerrar el caso sin evaluación completada?" className="flex flex-col gap-2 rounded-lg border border-border p-3">
                  <input type="hidden" name="referral_id" value={r.id} />
                  <p className="font-semibold">Cerrar sin evaluación</p>
                  <Label htmlFor="close-status">Motivo</Label>
                  <NativeSelect id="close-status" name="status" defaultValue="unable_to_contact">
                    <option value="unable_to_contact">No se pudo contactar</option>
                    <option value="declined">Paciente declinó</option>
                    <option value="cancelled">Cancelado</option>
                  </NativeSelect>
                  <Label htmlFor="justification">Justificación (mínimo 10 caracteres)</Label>
                  <Textarea id="justification" name="justification" required minLength={10} className="min-h-16" />
                  <SubmitButton variant="destructive">Cerrar caso</SubmitButton>
                </ActionForm>
              </CardContent>
            </Card>
          ) : null}
        </div>

        <aside className="flex flex-col gap-4">
          <Card>
            <CardHeader>
              <CardTitle>Paciente</CardTitle>
            </CardHeader>
            <CardContent className="text-sm">
              <Link href={`/patients/${p.id}`} className="font-semibold text-primary underline underline-offset-4">
                {p.first_name} {p.last_name}
              </Link>
              <p>{formatDate(p.date_of_birth)}</p>
              <p>Teléfono: {p.phone ?? "—"}</p>
              <p>Prefiere: {CONTACT_METHOD_LABELS[p.preferred_contact_method]}</p>
              <p>Transporte: {p.needs_transport ? "Necesita asistencia" : "No"}</p>
              {contacts?.length ? (
                <div className="mt-2">
                  <p className="font-semibold">Contactos autorizados</p>
                  {contacts.map((c) => (
                    <p key={c.full_name}>
                      {c.full_name} {c.relationship ? `(${c.relationship})` : ""} · {c.phone ?? "—"}
                    </p>
                  ))}
                </div>
              ) : null}
            </CardContent>
          </Card>
        </aside>
      </div>
    </>
  );
}
