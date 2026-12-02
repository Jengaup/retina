import type { Metadata } from "next";
import { requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { reportFiltersSchema } from "@/lib/domain/schemas";
import { RESULT_LABELS, STATUS_LABELS, PR_MUNICIPALITIES } from "@/lib/domain/labels";
import { groupLabel } from "@/lib/domain/report-labels";
import { SCREENING_STATUSES } from "@/lib/domain/screening-state";
import { getMembersWithNames } from "@/lib/members";
import { PageHeader, EmptyState } from "@/components/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert } from "@/components/ui/alert";
import type { Database } from "@/lib/supabase/database.types";

export const metadata: Metadata = { title: "Reportes" };

const GROUPS = [
  ["location", "Clínica / ubicación"],
  ["municipality", "Municipio del paciente"],
  ["event", "Jornada"],
  ["technician", "Técnico"],
  ["status", "Estado"],
  ["result", "Resultado"],
  ["referral_status", "Estado del referido"],
  ["month", "Mes"],
  ["organization", "Organización"],
] as const;


export default async function ReportsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const ctx = await requirePermission("reports.view");
  const raw = await searchParams;
  const f = reportFiltersSchema.parse(Object.fromEntries(Object.entries(raw).filter(([, v]) => v)));
  const supabase = await createClient();
  const [{ data: rows, error }, { data: locations }, { data: events }, techs] = await Promise.all([
    supabase.rpc("screening_report", {
      p_organization_id: ctx.active.organization_id,
      p_group_by: f.group_by,
      p_from: f.from,
      p_to: f.to,
      p_location_id: f.location_id,
      p_municipality: f.municipality,
      p_event_id: f.event_id,
      p_technician_id: f.technician_id,
      p_status: f.status,
      p_result: f.result,
    }),
    supabase.from("locations").select("id, name").eq("organization_id", ctx.active.organization_id).order("name"),
    supabase.from("screening_events").select("id, name, event_date").eq("organization_id", ctx.active.organization_id).order("event_date", { ascending: false }).limit(100),
    getMembersWithNames(supabase, ctx.active.organization_id, "technician", false),
  ]);
  const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v) as [string, string][]).toString();
  const totals = (rows ?? []).reduce(
    (acc, r) => {
      for (const k of ["screenings", "completed", "positive", "ungradable", "negative", "referrals", "referrals_completed", "referrals_open"] as const) acc[k] += Number(r[k]);
      return acc;
    },
    { screenings: 0, completed: 0, positive: 0, ungradable: 0, negative: 0, referrals: 0, referrals_completed: 0, referrals_open: 0 },
  );

  return (
    <>
      <PageHeader
        title="Reportes"
        description="Datos agregados sin identificar pacientes. Las exportaciones quedan registradas en la auditoría."
        actions={
          <Button asChild variant="secondary">
            <a href={`/api/reports/export?${qs}`} download>Exportar CSV</a>
          </Button>
        }
      />
      <Card className="mb-4">
        <CardContent className="pt-5">
          <form className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" action="/reports">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="group_by">Agrupar por</Label>
              <NativeSelect id="group_by" name="group_by" defaultValue={f.group_by}>
                {GROUPS.map(([k, l]) => (
                  <option key={k} value={k}>{l}</option>
                ))}
              </NativeSelect>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="from">Desde</Label>
              <Input id="from" name="from" type="date" defaultValue={f.from} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="to">Hasta</Label>
              <Input id="to" name="to" type="date" defaultValue={f.to} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="location_id">Clínica</Label>
              <NativeSelect id="location_id" name="location_id" defaultValue={f.location_id ?? ""}>
                <option value="">Todas</option>
                {locations?.map((l) => (
                  <option key={l.id} value={l.id}>{l.name}</option>
                ))}
              </NativeSelect>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="municipality">Municipio</Label>
              <NativeSelect id="municipality" name="municipality" defaultValue={f.municipality ?? ""}>
                <option value="">Todos</option>
                {PR_MUNICIPALITIES.map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </NativeSelect>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="event_id">Jornada</Label>
              <NativeSelect id="event_id" name="event_id" defaultValue={f.event_id ?? ""}>
                <option value="">Todas</option>
                {events?.map((e) => (
                  <option key={e.id} value={e.id}>{e.name} ({e.event_date})</option>
                ))}
              </NativeSelect>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="technician_id">Técnico</Label>
              <NativeSelect id="technician_id" name="technician_id" defaultValue={f.technician_id ?? ""}>
                <option value="">Todos</option>
                {techs.map((t) => (
                  <option key={t.user_id} value={t.user_id}>{t.full_name}</option>
                ))}
              </NativeSelect>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="status">Estado</Label>
              <NativeSelect id="status" name="status" defaultValue={f.status ?? ""}>
                <option value="">Todos</option>
                {SCREENING_STATUSES.map((s) => (
                  <option key={s} value={s}>{STATUS_LABELS[s]}</option>
                ))}
              </NativeSelect>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="result">Resultado</Label>
              <NativeSelect id="result" name="result" defaultValue={f.result ?? ""}>
                <option value="">Todos</option>
                {(Object.keys(RESULT_LABELS) as Database["public"]["Enums"]["ai_result"][]).map((r) => (
                  <option key={r} value={r}>{RESULT_LABELS[r].title}</option>
                ))}
              </NativeSelect>
            </div>
            <div className="flex items-end">
              <Button type="submit">Aplicar filtros</Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {error ? <Alert tone="danger">No se pudo generar el reporte.</Alert> : null}
      {!rows?.length ? (
        <EmptyState title="Sin datos" description="No hay estudios que coincidan con los filtros." />
      ) : (
        <Card>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm" data-testid="report-table">
              <caption className="sr-only">Reporte agregado de cernimientos</caption>
              <thead className="bg-muted text-left">
                <tr>
                  <th scope="col" className="p-3">Grupo</th>
                  <th scope="col" className="p-3 text-right">Estudios</th>
                  <th scope="col" className="p-3 text-right">Completados</th>
                  <th scope="col" className="p-3 text-right">Sugieren referido</th>
                  <th scope="col" className="p-3 text-right">No evaluables</th>
                  <th scope="col" className="p-3 text-right">No referibles</th>
                  <th scope="col" className="p-3 text-right">Referidos</th>
                  <th scope="col" className="p-3 text-right">Ref. completados</th>
                  <th scope="col" className="p-3 text-right">Ref. abiertos</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((r) => (
                  <tr key={r.group_key}>
                    <th scope="row" className="p-3 text-left font-medium">{groupLabel(f.group_by, r.group_key, r.group_label)}</th>
                    <td className="p-3 text-right tabular-nums">{r.screenings}</td>
                    <td className="p-3 text-right tabular-nums">{r.completed}</td>
                    <td className="p-3 text-right tabular-nums">{r.positive}</td>
                    <td className="p-3 text-right tabular-nums">{r.ungradable}</td>
                    <td className="p-3 text-right tabular-nums">{r.negative}</td>
                    <td className="p-3 text-right tabular-nums">{r.referrals}</td>
                    <td className="p-3 text-right tabular-nums">{r.referrals_completed}</td>
                    <td className="p-3 text-right tabular-nums">{r.referrals_open}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-muted font-semibold">
                <tr>
                  <th scope="row" className="p-3 text-left">Total</th>
                  {(["screenings", "completed", "positive", "ungradable", "negative", "referrals", "referrals_completed", "referrals_open"] as const).map((k) => (
                    <td key={k} className="p-3 text-right tabular-nums">{totals[k]}</td>
                  ))}
                </tr>
              </tfoot>
            </table>
          </div>
        </Card>
      )}
    </>
  );
}
