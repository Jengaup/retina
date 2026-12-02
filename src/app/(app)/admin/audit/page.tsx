import type { Metadata } from "next";
import Link from "next/link";
import { requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { getMembersWithNames } from "@/lib/members";
import { PageHeader, EmptyState } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatDateTime } from "@/lib/utils";

export const metadata: Metadata = { title: "Auditoría" };
const PAGE = 50;

export default async function AuditPage({ searchParams }: { searchParams: Promise<{ action?: string; entity?: string; page?: string }> }) {
  const ctx = await requirePermission("audit.view");
  const sp = await searchParams;
  const page = Math.max(0, Number(sp.page ?? 0) || 0);
  const supabase = await createClient();
  let q = supabase
    .from("audit_events")
    .select("*", { count: "exact" })
    .eq("organization_id", ctx.active.organization_id)
    .order("created_at", { ascending: false })
    .range(page * PAGE, page * PAGE + PAGE - 1);
  if (sp.action) q = q.ilike("action", `%${sp.action.replace(/[%_]/g, "")}%`);
  if (sp.entity) q = q.eq("entity_id", sp.entity);
  const [{ data, count }, members] = await Promise.all([q, getMembersWithNames(supabase, ctx.active.organization_id, undefined, false)]);
  const who = (id: string | null) => (id ? members.find((m) => m.user_id === id)?.full_name ?? id.slice(0, 8) : "Sistema");
  const params = (p: number) => new URLSearchParams({ ...(sp.action ? { action: sp.action } : {}), ...(sp.entity ? { entity: sp.entity } : {}), page: String(p) }).toString();

  return (
    <>
      <PageHeader title="Registro de auditoría" description="Solo lectura. Los registros no se pueden modificar ni borrar." />
      <form className="mb-4 flex flex-wrap gap-2" action="/admin/audit">
        <label className="sr-only" htmlFor="action">Acción</label>
        <Input id="action" name="action" placeholder="Acción (ej. view, screenings.update, export)" defaultValue={sp.action} className="max-w-xs" />
        <label className="sr-only" htmlFor="entity">ID de entidad</label>
        <Input id="entity" name="entity" placeholder="ID de entidad" defaultValue={sp.entity} className="max-w-xs" />
        <Button type="submit" variant="secondary">Filtrar</Button>
      </form>
      {!data?.length ? (
        <EmptyState title="Sin eventos" description="No hay eventos que coincidan." />
      ) : (
        <Card>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm" data-testid="audit-table">
              <caption className="sr-only">Eventos de auditoría</caption>
              <thead className="bg-muted text-left">
                <tr>
                  <th scope="col" className="p-3">Fecha y hora</th>
                  <th scope="col" className="p-3">Usuario</th>
                  <th scope="col" className="p-3">Acción</th>
                  <th scope="col" className="p-3">Entidad</th>
                  <th scope="col" className="p-3">Cambios relevantes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {data.map((e) => (
                  <tr key={e.id} className="align-top">
                    <td className="whitespace-nowrap p-3">{formatDateTime(e.created_at)}</td>
                    <td className="p-3">{who(e.actor_id)}</td>
                    <td className="p-3 font-mono">{e.action}</td>
                    <td className="p-3">
                      {e.entity_type}
                      {e.entity_id ? (
                        <Link className="block font-mono text-xs text-primary underline" href={`/admin/audit?entity=${e.entity_id}`}>
                          {e.entity_id.slice(0, 8)}…
                        </Link>
                      ) : null}
                    </td>
                    <td className="max-w-md p-3">
                      <code className="block whitespace-pre-wrap break-all text-xs">{JSON.stringify(e.details)}</code>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
      <div className="mt-4 flex items-center gap-3">
        {page > 0 ? (
          <Button asChild variant="outline">
            <Link href={`/admin/audit?${params(page - 1)}`}>Anterior</Link>
          </Button>
        ) : null}
        <span className="text-sm">Página {page + 1} de {Math.max(1, Math.ceil((count ?? 0) / PAGE))}</span>
        {(page + 1) * PAGE < (count ?? 0) ? (
          <Button asChild variant="outline">
            <Link href={`/admin/audit?${params(page + 1)}`}>Siguiente</Link>
          </Button>
        ) : null}
      </div>
    </>
  );
}
