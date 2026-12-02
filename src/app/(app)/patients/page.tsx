import type { Metadata } from "next";
import Link from "next/link";
import { Plus, Search } from "lucide-react";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/domain/permissions";
import { PageHeader, EmptyState } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { ageFrom, formatDate } from "@/lib/utils";

export const metadata: Metadata = { title: "Pacientes" };

export default async function PatientsPage({ searchParams }: { searchParams: Promise<{ q?: string; filter?: string }> }) {
  const ctx = await requireSession();
  const { q = "", filter } = await searchParams;
  const supabase = await createClient();

  let query = supabase
    .from("patients")
    .select("id, first_name, last_name, date_of_birth, medical_record_number, municipality, last_retinal_exam_date, diabetes_confirmed, needs_transport")
    .eq("organization_id", ctx.active.organization_id)
    .order("last_name")
    .limit(100);

  const term = q.trim().replace(/[%_,()]/g, " ").slice(0, 60);
  if (term) {
    const digits = term.replace(/\D/g, "");
    const ors = [`full_name_normalized.ilike.%${term.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")}%`, `medical_record_number.ilike.%${term}%`];
    if (digits.length >= 4) ors.push(`phone_digits.like.%${digits}%`);
    query = query.or(ors.join(","));
  }
  const { data: patients } = await query;

  // Pendiente de examen anual: sin examen en el último año y sin estudio evaluado en 365 días.
  const ids = (patients ?? []).map((p) => p.id);
  const { data: recent } = ids.length
    ? await supabase
        .from("screenings")
        .select("patient_id, status, ai_assessments(overall_result, analyzed_at)")
        .in("patient_id", ids)
        .gte("created_at", new Date(Date.now() - 365 * 86400000).toISOString())
    : { data: [] };
  const screenedRecently = new Set(
    (recent ?? []).filter((s) => s.ai_assessments.some((a) => a.overall_result !== "ungradable")).map((s) => s.patient_id),
  );
  const isPending = (p: NonNullable<typeof patients>[number]) =>
    p.diabetes_confirmed &&
    !screenedRecently.has(p.id) &&
    (!p.last_retinal_exam_date || new Date(p.last_retinal_exam_date) < new Date(Date.now() - 365 * 86400000));

  const list = (patients ?? []).filter((p) => (filter === "pending" ? isPending(p) : true));

  return (
    <>
      <PageHeader
        title="Pacientes"
        description={ctx.active.role === "technician" ? "Solo se muestran los pacientes asignados a usted." : "Busque por nombre, expediente o teléfono."}
        actions={
          can(ctx.active.role, "patients.create") ? (
            <Button asChild size="lg">
              <Link href="/patients/new">
                <Plus aria-hidden="true" /> Registrar paciente
              </Link>
            </Button>
          ) : null
        }
      />
      <form role="search" className="mb-4 flex flex-wrap gap-2" action="/patients">
        <label htmlFor="q" className="sr-only">Buscar paciente</label>
        <Input id="q" name="q" defaultValue={q} placeholder="Nombre, expediente o teléfono" className="max-w-md flex-1" />
        <select name="filter" defaultValue={filter ?? ""} className="min-h-11 rounded-lg border-2 border-input bg-card px-3" aria-label="Filtro">
          <option value="">Todos</option>
          <option value="pending">Pendientes de examen anual</option>
        </select>
        <Button type="submit" variant="secondary">
          <Search aria-hidden="true" /> Buscar
        </Button>
      </form>

      {list.length === 0 ? (
        <EmptyState
          title={q ? "No se encontraron pacientes" : "Aún no hay pacientes"}
          description={q ? "Verifique la ortografía o busque por expediente o teléfono." : "Registre el primer paciente para comenzar."}
        />
      ) : (
        <Card>
          <ul className="divide-y divide-border" aria-label="Lista de pacientes">
            {list.map((p) => (
              <li key={p.id}>
                <Link href={`/patients/${p.id}`} className="flex min-h-14 flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-muted">
                  <span className="font-semibold text-primary underline-offset-4 hover:underline">
                    {p.last_name}, {p.first_name}
                  </span>
                  <span className="text-sm text-muted-foreground">
                    {formatDate(p.date_of_birth)} ({ageFrom(p.date_of_birth)} años) · Exp. {p.medical_record_number ?? "—"} · {p.municipality}
                  </span>
                  <span className="ml-auto flex gap-2">
                    {isPending(p) ? <Badge tone="warning">Pendiente de examen anual</Badge> : <Badge tone="success">Examen al día</Badge>}
                    {p.needs_transport ? <Badge tone="info">Transporte</Badge> : null}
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
