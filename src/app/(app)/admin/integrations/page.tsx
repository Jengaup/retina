import type { Metadata } from "next";
import { requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/submit-button";
import { validateAiProvider } from "../actions";

export const metadata: Metadata = { title: "Integraciones" };

export default async function IntegrationsPage() {
  const ctx = await requirePermission("admin.integrations");
  const supabase = await createClient();
  const { data } = await supabase.from("integration_configs").select("*").eq("organization_id", ctx.active.organization_id).order("kind");
  return (
    <>
      <PageHeader title="Proveedores de IA y notificaciones" />
      <Alert tone="warning" className="mb-4">
        <AlertTitle>Solo proveedores simulados en este MVP</AlertTitle>
        <AlertDescription>
          La integración clínica requiere un sistema de IA de retina autorizado por la FDA, contrato BAA, documentación oficial del fabricante y
          validación. Los secretos se configuran como variables de entorno del servidor; nunca se guardan en esta tabla ni se muestran en el navegador.
        </AlertDescription>
      </Alert>
      <div className="grid gap-4 md:grid-cols-2">
        {data?.map((c) => (
          <Card key={c.id}>
            <CardHeader>
              <CardTitle>{c.display_name}</CardTitle>
              <CardDescription>
                {c.kind === "retinal_ai" ? "Análisis de imágenes de retina" : "Notificaciones a pacientes"} · clave <code>{c.provider_key}</code>
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <div className="flex gap-2">
                {c.enabled ? <Badge tone="success">Habilitado</Badge> : <Badge>Deshabilitado</Badge>}
                {c.provider_key === "mock" ? <Badge tone="warning">Simulado</Badge> : null}
              </div>
              <p className="text-sm">Variable de secreto: {c.secret_env_var ? <code>{c.secret_env_var}</code> : "no requerida"}</p>
              <pre className="overflow-x-auto rounded-md bg-muted p-2 text-xs">{JSON.stringify(c.settings, null, 2)}</pre>
              {c.kind === "retinal_ai" ? (
                <ActionForm action={validateAiProvider}>
                  <input type="hidden" name="provider_key" value={c.provider_key} />
                  <SubmitButton variant="secondary" pendingText="Validando…">Validar configuración</SubmitButton>
                </ActionForm>
              ) : null}
            </CardContent>
          </Card>
        ))}
        <Card>
          <CardHeader>
            <CardTitle>Proveedor autorizado (pendiente)</CardTitle>
            <CardDescription>Estructura del adaptador disponible en el código. Ver docs/AI_PROVIDER_INTEGRATION.md.</CardDescription>
          </CardHeader>
          <CardContent>
            <ActionForm action={validateAiProvider}>
              <input type="hidden" name="provider_key" value="fda_authorized" />
              <SubmitButton variant="outline" pendingText="Validando…">Validar adaptador real</SubmitButton>
            </ActionForm>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
