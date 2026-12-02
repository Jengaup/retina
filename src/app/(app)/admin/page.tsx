import type { Metadata } from "next";
import Link from "next/link";
import { requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { getMembersWithNames } from "@/lib/members";
import { ROLE_LABELS } from "@/lib/domain/labels";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, NativeSelect } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/submit-button";
import { inviteMember, setMemberRole } from "./actions";

export const metadata: Metadata = { title: "Administración" };

const SECTIONS = [
  ["/admin/locations", "Ubicaciones y clínicas"],
  ["/admin/providers", "Especialistas y centros de referido"],
  ["/admin/integrations", "Proveedores de IA y notificaciones"],
  ["/admin/audit", "Registro de auditoría"],
  ["/reports", "Reportes y exportaciones"],
] as const;

export default async function AdminPage() {
  const ctx = await requirePermission("admin.members");
  const supabase = await createClient();
  const members = await getMembersWithNames(supabase, ctx.active.organization_id, undefined, false);
  return (
    <>
      <PageHeader title="Administración" description={ctx.active.organization_name} />
      <nav aria-label="Secciones de administración" className="mb-5">
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
          {SECTIONS.map(([href, label]) => (
            <li key={href}>
              <Link href={href} className="flex min-h-14 items-center rounded-lg border-2 border-border bg-card px-4 font-semibold text-primary hover:bg-muted">
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Usuarios y roles</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="divide-y divide-border" data-testid="members">
              {members.map((m) => (
                <li key={m.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{m.full_name}</p>
                    <p className="text-sm text-muted-foreground">{m.email}</p>
                  </div>
                  {!m.active ? <Badge tone="neutral">Inactivo</Badge> : null}
                  <ActionForm action={setMemberRole} className="flex flex-wrap items-center gap-2">
                    <input type="hidden" name="member_id" value={m.id} />
                    <label className="sr-only" htmlFor={`role-${m.id}`}>Rol de {m.full_name}</label>
                    <NativeSelect id={`role-${m.id}`} name="role" defaultValue={m.role} className="w-auto">
                      {Object.entries(ROLE_LABELS).map(([k, l]) => (
                        <option key={k} value={k}>{l}</option>
                      ))}
                    </NativeSelect>
                    <label className="flex min-h-11 items-center gap-2 text-sm font-semibold">
                      <input type="checkbox" name="active" defaultChecked={m.active} className="size-5" /> Activo
                    </label>
                    <SubmitButton size="sm" variant="outline">Guardar</SubmitButton>
                  </ActionForm>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Invitar usuario</CardTitle>
            <CardDescription>Recibirá un enlace por correo para crear su contraseña.</CardDescription>
          </CardHeader>
          <CardContent>
            <ActionForm action={inviteMember} className="flex flex-col gap-3" resetOnSuccess>
              <Label htmlFor="full_name">Nombre completo</Label>
              <Input id="full_name" name="full_name" required />
              <Label htmlFor="email">Correo electrónico</Label>
              <Input id="email" name="email" type="email" required />
              <Label htmlFor="role">Rol</Label>
              <NativeSelect id="role" name="role" defaultValue="technician">
                {Object.entries(ROLE_LABELS).map(([k, l]) => (
                  <option key={k} value={k}>{l}</option>
                ))}
              </NativeSelect>
              <SubmitButton>Enviar invitación</SubmitButton>
            </ActionForm>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
