import type { Metadata } from "next";
import Link from "next/link";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { STATUS_LABELS } from "@/lib/domain/labels";
import { SCREENING_STATUSES, type ScreeningStatus } from "@/lib/domain/screening-state";
import { PageHeader, EmptyState } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/input";
import { ResultBadge, StatusBadge } from "@/components/status-badge";
import { formatDateTime } from "@/lib/utils";

export const metadata: Metadata = { title: "Estudios" };

export default async function ScreeningsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const ctx = await requireSession();
  const sp = await searchParams;
  const status = SCREENING_STATUSES.includes(sp.status as ScreeningStatus) ? (sp.status as ScreeningStatus) : undefined;
  const defaultStatus = ctx.active.role === "reviewer" && !sp.status ? "clinical_review_pending" : status;
  const supabase = await createClient();
  let q = supabase
    .from("screenings")
    .select("id, status, created_at, patients(first_name, last_name), locations(name), ai_assessments(overall_result, created_at)")
    .eq("organization_id", ctx.active.organization_id)
    .order("created_at", { ascending: false })
    .limit(100);
  if (defaultStatus) q = q.eq("status", defaultStatus);
  const { data } = await q;

  return (
    <>
      <PageHeader
        title={ctx.active.role === "reviewer" ? "Revisión clínica" : "Estudios"}
        description={ctx.active.role === "technician" ? "Estudios de sus pacientes asignados." : "Filtre por estado para encontrar estudios."}
      />
      <form className="mb-4 flex flex-wrap items-end gap-2" action="/screenings">
        <label className="flex flex-col gap-1 text-sm font-semibold" htmlFor="status">
          Estado
          <NativeSelect id="status" name="status" defaultValue={defaultStatus ?? ""} className="min-w-64">
            <option value="">Todos</option>
            {SCREENING_STATUSES.map((s) => (
              <option key={s} value={s}>{STATUS_LABELS[s]}</option>
            ))}
          </NativeSelect>
        </label>
        <Button type="submit" variant="secondary">Filtrar</Button>
      </form>
      {!data?.length ? (
        <EmptyState title="No hay estudios" description={defaultStatus ? "No hay estudios en este estado." : "Aún no se han registrado estudios."} />
      ) : (
        <Card>
          <ul className="divide-y divide-border">
            {data.map((s) => {
              const ai = [...s.ai_assessments].sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
              return (
                <li key={s.id}>
                  <Link href={`/screenings/${s.id}`} className="flex min-h-14 flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-muted">
                    <span className="font-semibold text-primary">{s.patients ? `${s.patients.last_name}, ${s.patients.first_name}` : "Paciente"}</span>
                    <span className="text-sm text-muted-foreground">{formatDateTime(s.created_at)} · {s.locations?.name}</span>
                    <span className="ml-auto flex flex-wrap gap-2">
                      <StatusBadge status={s.status} />
                      {ai ? <ResultBadge result={ai.overall_result} /> : null}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </>
  );
}
