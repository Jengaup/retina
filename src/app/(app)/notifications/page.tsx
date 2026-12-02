import type { Metadata } from "next";
import Link from "next/link";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/domain/permissions";
import { renderTemplate, type TemplateKey } from "@/lib/notifications/templates";
import { PageHeader, EmptyState } from "@/components/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/submit-button";
import { formatDateTime } from "@/lib/utils";
import { markNotificationRead } from "../actions";
import { dispatchNotificationsAction } from "./actions";

export const metadata: Metadata = { title: "Avisos" };

const STATUS_LABEL = { queued: "En cola", simulated_sent: "Enviado (simulado)", sent: "Enviado", failed: "Falló", blocked: "Bloqueado" } as const;

export default async function NotificationsPage() {
  const ctx = await requireSession();
  const supabase = await createClient();
  const { data: mine } = await supabase
    .from("notifications")
    .select("*")
    .eq("recipient_user_id", ctx.userId)
    .order("created_at", { ascending: false })
    .limit(50);
  const canSeeOutbound = can(ctx.active.role, "referrals.manage");
  const { data: outbound } = canSeeOutbound
    ? await supabase
        .from("notifications")
        .select("id, channel, template_key, status, status_detail, scheduled_for, sent_at, created_at")
        .eq("organization_id", ctx.active.organization_id)
        .is("recipient_user_id", null)
        .order("created_at", { ascending: false })
        .limit(50)
    : { data: [] };

  return (
    <>
      <PageHeader title="Avisos" description="Avisos internos y recordatorios a pacientes. Los mensajes externos nunca incluyen resultados ni información clínica." />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Mis avisos</CardTitle>
          </CardHeader>
          <CardContent>
            {!mine?.length ? (
              <EmptyState title="Sin avisos" description="No tiene avisos pendientes." />
            ) : (
              <ul className="flex flex-col gap-2">
                {mine.map((n) => {
                  const t = renderTemplate(n.template_key as TemplateKey);
                  const sid = (n.payload as { screening_id?: string }).screening_id;
                  return (
                    <li key={n.id} className="rounded-lg border border-border p-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-semibold">{t.title}</p>
                        {!n.read_at ? <Badge tone="info">Nuevo</Badge> : null}
                      </div>
                      <p className="text-sm">{t.body}</p>
                      <p className="text-sm text-muted-foreground">{formatDateTime(n.created_at)}</p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {sid ? (
                          <Link href={`/screenings/${sid}`} className="inline-flex min-h-11 items-center font-semibold text-primary underline underline-offset-4">
                            Abrir estudio
                          </Link>
                        ) : null}
                        {!n.read_at ? (
                          <form action={markNotificationRead.bind(null, n.id)}>
                            <SubmitButton size="sm" variant="ghost" pendingText="…">Marcar como leído</SubmitButton>
                          </form>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>

        {canSeeOutbound ? (
          <Card>
            <CardHeader>
              <CardTitle>Recordatorios a pacientes</CardTitle>
              <CardDescription>Proveedor SIMULADO: no se envía ningún SMS, WhatsApp ni correo real.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <ActionForm action={dispatchNotificationsAction}>
                <SubmitButton variant="secondary" pendingText="Procesando…">Procesar cola (simulado)</SubmitButton>
              </ActionForm>
              <ul className="flex flex-col gap-2 text-sm">
                {outbound?.map((n) => (
                  <li key={n.id} className="rounded-md border border-border p-2">
                    <p className="font-semibold">
                      {renderTemplate(n.template_key as TemplateKey).title} · {n.channel.toUpperCase()} · {STATUS_LABEL[n.status]}
                    </p>
                    <p className="text-muted-foreground">
                      Programado {formatDateTime(n.scheduled_for)}{n.sent_at ? ` · Procesado ${formatDateTime(n.sent_at)}` : ""}
                    </p>
                    {n.status_detail ? <p>{n.status_detail}</p> : null}
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        ) : null}
      </div>
    </>
  );
}
