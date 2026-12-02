import type { Metadata } from "next";
import Link from "next/link";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { ASSIGNMENT_STATUS_LABELS } from "@/lib/domain/labels";
import { PageHeader, EmptyState } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/status-badge";
import { formatDate, todayISO } from "@/lib/utils";

export const metadata: Metadata = { title: "Mi lista del día" };

export default async function WorklistPage() {
  const ctx = await requireSession();
  const supabase = await createClient();
  const today = todayISO();
  const { data: assignments } = await supabase
    .from("screening_assignments")
    .select("id, status, patient_id, screening_event_id, patients(first_name, last_name, date_of_birth, needs_transport), screening_events!inner(id, name, event_date, locations(name))")
    .eq("technician_id", ctx.userId)
    .eq("screening_events.event_date", today)
    .order("created_at");
  const patientIds = (assignments ?? []).map((a) => a.patient_id);
  const { data: screenings } = patientIds.length
    ? await supabase.from("screenings").select("id, patient_id, status, created_at").in("patient_id", patientIds).order("created_at", { ascending: false })
    : { data: [] };
  const { data: upcoming } = await supabase
    .from("screening_assignments")
    .select("id, screening_events!inner(name, event_date)")
    .eq("technician_id", ctx.userId)
    .gt("screening_events.event_date", today)
    .limit(20);

  const byEvent = new Map<string, NonNullable<typeof assignments>>();
  for (const a of assignments ?? []) {
    const k = a.screening_event_id;
    byEvent.set(k, [...(byEvent.get(k) ?? []), a]);
  }

  return (
    <>
      <PageHeader title="Mi lista del día" description={`${formatDate(today)} · Pacientes asignados a usted`} />
      {byEvent.size === 0 ? (
        <EmptyState title="No tiene pacientes asignados hoy" description="Cuando el coordinador le asigne pacientes a una jornada de hoy, aparecerán aquí." />
      ) : (
        [...byEvent.values()].map((list) => {
          const ev = list[0]!.screening_events;
          return (
            <Card key={ev.id} className="mb-4">
              <CardHeader>
                <CardTitle>{ev.name}</CardTitle>
                <p className="text-sm text-muted-foreground">{ev.locations?.name}</p>
              </CardHeader>
              <CardContent className="p-0 sm:p-0">
                <ul className="divide-y divide-border" data-testid="worklist">
                  {list.map((a) => {
                    const scr = screenings?.find((s) => s.patient_id === a.patient_id);
                    return (
                      <li key={a.id}>
                        <Link href={scr ? `/screenings/${scr.id}` : `/patients/${a.patient_id}`} className="flex min-h-16 flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-muted">
                          <span className="text-lg font-semibold text-primary">
                            {a.patients?.first_name} {a.patients?.last_name}
                          </span>
                          <span className="text-sm text-muted-foreground">{formatDate(a.patients?.date_of_birth)}</span>
                          <span className="ml-auto flex flex-wrap gap-2">
                            {a.patients?.needs_transport ? <Badge tone="info">Transporte</Badge> : null}
                            {scr ? <StatusBadge status={scr.status} /> : <Badge tone="neutral">{ASSIGNMENT_STATUS_LABELS[a.status]}</Badge>}
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </CardContent>
            </Card>
          );
        })
      )}
      {upcoming?.length ? (
        <p className="mt-4 text-sm text-muted-foreground">
          Próximas jornadas: {[...new Set(upcoming.map((u) => `${u.screening_events.name} (${formatDate(u.screening_events.event_date)})`))].join(", ")}
        </p>
      ) : null}
    </>
  );
}
