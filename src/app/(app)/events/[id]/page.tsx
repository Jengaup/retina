import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/domain/permissions";
import { ASSIGNMENT_STATUS_LABELS, EVENT_STATUS_LABELS } from "@/lib/domain/labels";
import { PageHeader, EmptyState } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { NativeSelect } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/status-badge";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/submit-button";
import { formatDate } from "@/lib/utils";
import { getMembersWithNames, type MemberWithName } from "@/lib/members";
import { assignPatient, updateAssignment, updateEventStatus } from "../actions";

export const metadata: Metadata = { title: "Jornada" };

export default async function EventPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireSession();
  const manage = can(ctx.active.role, "events.manage");
  const supabase = await createClient();
  const { data: ev } = await supabase
    .from("screening_events")
    .select("*, locations(name, municipality)")
    .eq("id", id)
    .eq("organization_id", ctx.active.organization_id)
    .maybeSingle();
  if (!ev) notFound();

  const [{ data: assignments }, { data: techs }, { data: patients }] = await Promise.all([
    supabase
      .from("screening_assignments")
      .select("id, status, technician_id, patient_id, patients(first_name, last_name, date_of_birth, needs_transport)")
      .eq("screening_event_id", id)
      .order("created_at"),
    manage ? getMembersWithNames(supabase, ev.organization_id, "technician").then((data) => ({ data })) : Promise.resolve({ data: [] as MemberWithName[] }),
    manage
      ? supabase.from("patients").select("id, first_name, last_name, date_of_birth").eq("organization_id", ev.organization_id).eq("diabetes_confirmed", true).order("last_name").limit(500)
      : Promise.resolve({ data: [] as never[] }),
  ]);
  const patientIds = (assignments ?? []).map((a) => a.patient_id);
  const { data: screenings } = patientIds.length
    ? await supabase.from("screenings").select("id, patient_id, status").eq("screening_event_id", id)
    : { data: [] };
  const assigned = new Set(patientIds);
  const techName = (uid: string | null) => techs?.find((t) => t.user_id === uid)?.full_name ?? (uid ? "Técnico" : "Sin asignar");

  return (
    <>
      <PageHeader title={ev.name} description={`${formatDate(ev.event_date)} · ${ev.locations?.name} (${ev.locations?.municipality})`} actions={<Badge>{EVENT_STATUS_LABELS[ev.status]}</Badge>} />
      {manage ? (
        <div className="mb-4 grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Agregar paciente</CardTitle>
            </CardHeader>
            <CardContent>
              <ActionForm action={assignPatient} className="flex flex-col gap-3" resetOnSuccess>
                <input type="hidden" name="event_id" value={ev.id} />
                <Label htmlFor="patient_id">Paciente</Label>
                <NativeSelect id="patient_id" name="patient_id" required>
                  <option value="">Seleccione…</option>
                  {patients?.filter((p) => !assigned.has(p.id)).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.last_name}, {p.first_name} ({formatDate(p.date_of_birth)})
                    </option>
                  ))}
                </NativeSelect>
                <Label htmlFor="technician_id">Técnico</Label>
                <NativeSelect id="technician_id" name="technician_id">
                  <option value="">Sin asignar</option>
                  {techs?.map((t) => (
                    <option key={t.user_id} value={t.user_id}>{t.full_name}</option>
                  ))}
                </NativeSelect>
                <SubmitButton>Agregar a la jornada</SubmitButton>
              </ActionForm>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Estado de la jornada</CardTitle>
            </CardHeader>
            <CardContent>
              <ActionForm action={updateEventStatus} className="flex flex-wrap items-end gap-2">
                <input type="hidden" name="event_id" value={ev.id} />
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="event-status">Estado</Label>
                  <NativeSelect id="event-status" name="status" defaultValue={ev.status}>
                    {Object.entries(EVENT_STATUS_LABELS).map(([k, l]) => (
                      <option key={k} value={k}>{l}</option>
                    ))}
                  </NativeSelect>
                </div>
                <SubmitButton variant="secondary">Actualizar</SubmitButton>
              </ActionForm>
              {ev.notes ? <p className="mt-3 text-sm">{ev.notes}</p> : null}
            </CardContent>
          </Card>
        </div>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Lista de pacientes ({assignments?.length ?? 0})</CardTitle>
        </CardHeader>
        <CardContent>
          {!assignments?.length ? (
            <EmptyState title="Sin pacientes" description="Agregue pacientes a esta jornada." />
          ) : (
            <ul className="divide-y divide-border" data-testid="event-assignments">
              {assignments.map((a) => {
                const scr = screenings?.find((s) => s.patient_id === a.patient_id);
                return (
                  <li key={a.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center">
                    <div className="min-w-0 flex-1">
                      <Link href={scr ? `/screenings/${scr.id}` : `/patients/${a.patient_id}`} className="font-semibold text-primary underline underline-offset-4">
                        {a.patients?.last_name}, {a.patients?.first_name}
                      </Link>
                      <p className="text-sm text-muted-foreground">
                        {formatDate(a.patients?.date_of_birth)} · {techName(a.technician_id)}
                        {a.patients?.needs_transport ? " · Necesita transporte" : ""}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {scr ? <StatusBadge status={scr.status} /> : <Badge>{ASSIGNMENT_STATUS_LABELS[a.status]}</Badge>}
                      {manage ? (
                        <ActionForm action={updateAssignment} className="flex flex-wrap items-center gap-2">
                          <input type="hidden" name="assignment_id" value={a.id} />
                          <input type="hidden" name="event_id" value={ev.id} />
                          <label className="sr-only" htmlFor={`tech-${a.id}`}>Técnico</label>
                          <NativeSelect id={`tech-${a.id}`} name="technician_id" defaultValue={a.technician_id ?? ""} className="w-auto">
                            <option value="">Sin técnico</option>
                            {techs?.map((t) => (
                              <option key={t.user_id} value={t.user_id}>{t.full_name}</option>
                            ))}
                          </NativeSelect>
                          <label className="sr-only" htmlFor={`st-${a.id}`}>Estado</label>
                          <NativeSelect id={`st-${a.id}`} name="status" defaultValue={a.status} className="w-auto">
                            {Object.entries(ASSIGNMENT_STATUS_LABELS).map(([k, l]) => (
                              <option key={k} value={k}>{l}</option>
                            ))}
                          </NativeSelect>
                          <SubmitButton size="sm" variant="outline">Guardar</SubmitButton>
                        </ActionForm>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
    </>
  );
}
