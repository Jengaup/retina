import type { Metadata } from "next";
import Link from "next/link";
import { Plus } from "lucide-react";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/domain/permissions";
import { EVENT_STATUS_LABELS } from "@/lib/domain/labels";
import { PageHeader, EmptyState } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { formatDate, todayISO } from "@/lib/utils";

export const metadata: Metadata = { title: "Jornadas" };

export default async function EventsPage() {
  const ctx = await requireSession();
  const supabase = await createClient();
  const { data: events } = await supabase
    .from("screening_events")
    .select("id, name, event_date, status, locations(name, municipality), screening_assignments(count)")
    .eq("organization_id", ctx.active.organization_id)
    .order("event_date", { ascending: false })
    .limit(100);
  const today = todayISO();
  return (
    <>
      <PageHeader
        title="Jornadas de cernimiento"
        actions={
          can(ctx.active.role, "events.manage") ? (
            <Button asChild size="lg">
              <Link href="/events/new">
                <Plus aria-hidden="true" /> Nueva jornada
              </Link>
            </Button>
          ) : null
        }
      />
      {!events?.length ? (
        <EmptyState title="No hay jornadas" description="Cree una jornada para organizar cernimientos en una ubicación y fecha." />
      ) : (
        <Card>
          <ul className="divide-y divide-border">
            {events.map((e) => (
              <li key={e.id}>
                <Link href={`/events/${e.id}`} className="flex min-h-14 flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-muted">
                  <span className="font-semibold text-primary">{e.name}</span>
                  <span className="text-sm text-muted-foreground">
                    {formatDate(e.event_date)} · {e.locations?.name} ({e.locations?.municipality})
                  </span>
                  <span className="ml-auto flex gap-2">
                    {e.event_date === today ? <Badge tone="info">Hoy</Badge> : null}
                    <Badge>{EVENT_STATUS_LABELS[e.status]}</Badge>
                    <Badge tone="neutral">{e.screening_assignments[0]?.count ?? 0} pacientes</Badge>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
