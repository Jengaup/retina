import type { Metadata } from "next";
import Link from "next/link";
import { requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { STATUS_LABELS, RESULT_LABELS } from "@/lib/domain/labels";
import { SCREENING_STATUSES } from "@/lib/domain/screening-state";
import type { Database } from "@/lib/supabase/database.types";

export const metadata: Metadata = { title: "Resumen" };

interface Metrics {
  patients_pending_screening: number;
  screenings_performed: number;
  positive_results: number;
  vision_threatening: number;
  ungradable_results: number;
  pending_review: number;
  referrals_pending: number;
  appointments_scheduled: number;
  cases_without_follow_up: number;
  screening_completion_rate: number | null;
  referral_completion_rate: number | null;
  avg_days_screening_to_referral_completed: number | null;
  status_counts: Record<string, number>;
  result_counts: Record<string, number>;
}

function Stat({ label, value, href, hint }: { label: string; value: string | number; href?: string; hint?: string }) {
  const body = (
    <Card className="h-full">
      <CardContent className="pt-4 sm:pt-5">
        <p className="text-sm font-semibold text-muted-foreground">{label}</p>
        <p className="mt-1 text-3xl font-bold tabular-nums">{value}</p>
        {hint ? <p className="mt-1 text-sm text-muted-foreground">{hint}</p> : null}
      </CardContent>
    </Card>
  );
  return href ? (
    <Link href={href} className="block rounded-lg hover:ring-2 hover:ring-primary/40">
      {body}
    </Link>
  ) : (
    body
  );
}

function Bars({ title, rows }: { title: string; rows: { label: string; value: number }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <table className="w-full text-sm">
          <caption className="sr-only">{title}</caption>
          <thead className="sr-only">
            <tr>
              <th scope="col">Categoría</th>
              <th scope="col">Cantidad</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.label} className="align-middle">
                <th scope="row" className="w-1/2 py-1.5 pr-2 text-left font-medium">
                  {r.label}
                </th>
                <td className="py-1.5">
                  <div className="flex items-center gap-2">
                    <div className="h-4 rounded-sm bg-primary" style={{ width: `${(r.value / max) * 100}%`, minWidth: r.value ? 4 : 0 }} aria-hidden="true" />
                    <span className="tabular-nums font-semibold">{r.value}</span>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </CardContent>
    </Card>
  );
}

export default async function DashboardPage() {
  const ctx = await requirePermission("dashboard.view");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("dashboard_metrics", { p_organization_id: ctx.active.organization_id });
  if (error || !data) {
    return <Alert tone="danger">No se pudieron cargar las métricas. Recargue la página.</Alert>;
  }
  const m = data as unknown as Metrics;
  const pct = (v: number | null) => (v === null ? "—" : `${v}%`);

  return (
    <>
      <PageHeader title="Resumen" description="Métricas agregadas de su organización. No incluye datos personales." />
      <section aria-labelledby="ops" className="mb-6">
        <h2 id="ops" className="sr-only">Indicadores operacionales</h2>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
          <Stat label="Pacientes pendientes de cernimiento" value={m.patients_pending_screening} href="/patients?filter=pending" />
          <Stat label="Estudios realizados" value={m.screenings_performed} />
          <Stat label="Resultados que sugieren referido" value={m.positive_results} hint={`${m.vision_threatening} prioritarios`} />
          <Stat label="Estudios no evaluables" value={m.ungradable_results} />
          <Stat label="Pendientes de revisión clínica" value={m.pending_review} href="/screenings?status=clinical_review_pending" />
          <Stat label="Referidos pendientes" value={m.referrals_pending} href="/referrals" />
          <Stat label="Citas programadas" value={m.appointments_scheduled} href="/referrals?status=scheduled" />
          <Stat label="Casos sin seguimiento (+7 días)" value={m.cases_without_follow_up} href="/referrals?stale=1" />
          <Stat label="Tasa de estudios completados" value={pct(m.screening_completion_rate)} />
          <Stat label="Tasa de referidos completados" value={pct(m.referral_completion_rate)} />
          <Stat
            label="Días promedio: cernimiento → evaluación especializada"
            value={m.avg_days_screening_to_referral_completed ?? "—"}
          />
        </div>
      </section>
      <div className="grid gap-4 lg:grid-cols-2">
        <Bars
          title="Estudios por estado"
          rows={SCREENING_STATUSES.map((s) => ({ label: STATUS_LABELS[s], value: m.status_counts[s] ?? 0 }))}
        />
        <Bars
          title="Resultados de IA (último por estudio)"
          rows={(["no_referable_dr_detected", "referable_dr_detected", "vision_threatening_dr_suspected", "ungradable"] as Database["public"]["Enums"]["ai_result"][]).map((r) => ({
            label: RESULT_LABELS[r].title,
            value: m.result_counts[r] ?? 0,
          }))}
        />
      </div>
    </>
  );
}
