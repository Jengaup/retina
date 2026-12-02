import type { Metadata } from "next";
import Link from "next/link";
import { requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { PRIORITY_LABELS, REFERRAL_STATUS_LABELS } from "@/lib/domain/labels";
import { PageHeader, EmptyState } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/input";
import { ReferralStatusBadge } from "@/components/status-badge";
import { formatDate } from "@/lib/utils";
import type { Database } from "@/lib/supabase/database.types";

export const metadata: Metadata = { title: "Referidos" };
type RS = Database["public"]["Enums"]["referral_status"];

export default async function ReferralsPage({ searchParams }: { searchParams: Promise<{ status?: string; stale?: string }> }) {
  const ctx = await requirePermission("referrals.view");
  const sp = await searchParams;
  const supabase = await createClient();
  let q = supabase
    .from("referrals")
    .select("id, status, priority, due_by, created_at, patients(first_name, last_name), referral_providers(name), follow_up_attempts(attempted_at), appointments(scheduled_for, status)")
    .eq("organization_id", ctx.active.organization_id)
    .order("created_at", { ascending: false })
    .limit(200);
  const open: RS[] = ["pending", "contacting", "scheduled"];
  if (sp.status && sp.status in REFERRAL_STATUS_LABELS) q = q.eq("status", sp.status as RS);
  else if (sp.status !== "all") q = q.in("status", open);
  const { data } = await q;
  const weekAgo = Date.now() - 7 * 86400000;
  const stale = (r: NonNullable<typeof data>[number]) =>
    open.includes(r.status) && r.status !== "scheduled" && new Date(r.created_at).getTime() < weekAgo && !r.follow_up_attempts.some((f) => new Date(f.attempted_at).getTime() > Date.now() - 14 * 86400000);
  const list = (data ?? []).filter((r) => (sp.stale ? stale(r) : true));
  const prioOrder = { urgent: 0, priority: 1, routine: 2 } as const;
  list.sort((a, b) => prioOrder[a.priority] - prioOrder[b.priority]);

  return (
    <>
      <PageHeader title="Referidos" description="Coordinación y seguimiento hasta completar la evaluación especializada." />
      <form className="mb-4 flex flex-wrap items-end gap-2" action="/referrals">
        <label className="flex flex-col gap-1 text-sm font-semibold" htmlFor="status">
          Estado
          <NativeSelect id="status" name="status" defaultValue={sp.status ?? ""}>
            <option value="">Abiertos</option>
            <option value="all">Todos</option>
            {Object.entries(REFERRAL_STATUS_LABELS).map(([k, l]) => (
              <option key={k} value={k}>{l}</option>
            ))}
          </NativeSelect>
        </label>
        <label className="flex min-h-11 items-center gap-2 font-semibold">
          <input type="checkbox" name="stale" value="1" defaultChecked={!!sp.stale} className="size-5" /> Solo sin seguimiento reciente
        </label>
        <Button type="submit" variant="secondary">Filtrar</Button>
      </form>
      {!list.length ? (
        <EmptyState title="No hay referidos" description="No hay referidos que coincidan con el filtro." />
      ) : (
        <Card>
          <ul className="divide-y divide-border">
            {list.map((r) => {
              const appt = r.appointments.find((a) => a.status === "scheduled");
              return (
                <li key={r.id}>
                  <Link href={`/referrals/${r.id}`} className="flex min-h-14 flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-muted">
                    <span className="font-semibold text-primary">{r.patients?.last_name}, {r.patients?.first_name}</span>
                    <span className="text-sm text-muted-foreground">
                      {r.referral_providers?.name ?? "Proveedor por asignar"} · Solicitado {formatDate(r.created_at)}
                      {r.due_by ? ` · Meta ${formatDate(r.due_by)}` : ""}
                      {appt ? ` · Cita ${formatDate(appt.scheduled_for)}` : ""}
                    </span>
                    <span className="ml-auto flex flex-wrap gap-2">
                      <Badge tone={r.priority === "urgent" ? "danger" : r.priority === "priority" ? "attention" : "neutral"}>{PRIORITY_LABELS[r.priority]}</Badge>
                      {stale(r) ? <Badge tone="warning">Sin seguimiento</Badge> : null}
                      <ReferralStatusBadge status={r.status} />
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
