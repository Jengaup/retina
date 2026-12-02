import { NextResponse, type NextRequest } from "next/server";
import { getSessionContext } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/domain/permissions";
import { reportFiltersSchema } from "@/lib/domain/schemas";
import { logSensitiveAccess } from "@/lib/audit";
import { toCsv } from "@/lib/csv";
import { groupLabel } from "@/lib/domain/report-labels";
import type { Json } from "@/lib/supabase/database.types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Exporta el reporte AGREGADO (sin identificadores de pacientes). Requiere permiso y queda auditado. */
export async function GET(request: NextRequest) {
  const ctx = await getSessionContext();
  if (!ctx) return NextResponse.json({ error: "Sesión expirada" }, { status: 401 });
  if (!can(ctx.active.role, "reports.export")) return NextResponse.json({ error: "No tiene permiso para exportar." }, { status: 403 });
  const f = reportFiltersSchema.parse(Object.fromEntries([...request.nextUrl.searchParams.entries()].filter(([, v]) => v)));
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("screening_report", {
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
  });
  if (error) return NextResponse.json({ error: "No se pudo generar el reporte." }, { status: 500 });

  await logSensitiveAccess(supabase, {
    organizationId: ctx.active.organization_id,
    action: "export.screening_report_csv",
    entityType: "report",
    entityId: f.group_by,
    details: { filters: f as unknown as Json, rows: data?.length ?? 0 },
  });

  const csv = toCsv(
    ["grupo", "estudios", "completados", "cancelados", "sugieren_referido", "amenaza_vision_sospecha", "no_evaluables", "no_referibles", "referidos", "referidos_completados", "referidos_abiertos"],
    (data ?? []).map((r) => [
      groupLabel(f.group_by, r.group_key, r.group_label),
      r.screenings,
      r.completed,
      r.cancelled,
      r.positive,
      r.vision_threatening,
      r.ungradable,
      r.negative,
      r.referrals,
      r.referrals_completed,
      r.referrals_open,
    ]),
  );
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="reporte-cernimientos-${f.group_by}-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
