import type { Metadata } from "next";
import { requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { SPECIALTY_LABELS } from "@/lib/domain/labels";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, NativeSelect } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/submit-button";
import { saveProvider } from "../actions";

export const metadata: Metadata = { title: "Proveedores de referido" };

type P = { id: string; name: string; specialty: string; phone: string | null; address: string | null; municipality: string | null; active: boolean };

function Fields({ p }: { p?: P }) {
  const k = p?.id ?? "new";
  return (
    <>
      {p ? <input type="hidden" name="id" value={p.id} /> : null}
      <div className="flex flex-col gap-1.5 lg:col-span-2">
        <Label htmlFor={`n-${k}`}>Nombre</Label>
        <Input id={`n-${k}`} name="name" defaultValue={p?.name} required />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`s-${k}`}>Especialidad</Label>
        <NativeSelect id={`s-${k}`} name="specialty" defaultValue={p?.specialty ?? "ophthalmology"}>
          {Object.entries(SPECIALTY_LABELS).map(([v, l]) => (
            <option key={v} value={v}>{l}</option>
          ))}
        </NativeSelect>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`ph-${k}`}>Teléfono</Label>
        <Input id={`ph-${k}`} name="phone" defaultValue={p?.phone ?? ""} />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`m-${k}`}>Municipio</Label>
        <Input id={`m-${k}`} name="municipality" defaultValue={p?.municipality ?? ""} />
      </div>
      <div className="flex flex-col gap-1.5 lg:col-span-2">
        <Label htmlFor={`a-${k}`}>Dirección</Label>
        <Input id={`a-${k}`} name="address" defaultValue={p?.address ?? ""} />
      </div>
      <label className="flex min-h-11 items-center gap-2 font-semibold">
        <input type="checkbox" name="active" defaultChecked={p?.active ?? true} className="size-5" /> Activo
      </label>
    </>
  );
}

export default async function ProvidersPage() {
  const ctx = await requirePermission("admin.providers");
  const supabase = await createClient();
  const { data } = await supabase.from("referral_providers").select("*").eq("organization_id", ctx.active.organization_id).is("deleted_at", null).order("name");
  return (
    <>
      <PageHeader title="Especialistas y centros de referido" />
      <div className="flex flex-col gap-4">
        {data?.map((p) => (
          <Card key={p.id}>
            <CardContent className="pt-5">
              <ActionForm action={saveProvider} className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Fields p={p} />
                <SubmitButton variant="outline">Guardar</SubmitButton>
              </ActionForm>
            </CardContent>
          </Card>
        ))}
        <Card>
          <CardHeader>
            <CardTitle>Nuevo proveedor</CardTitle>
          </CardHeader>
          <CardContent>
            <ActionForm action={saveProvider} className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-4" resetOnSuccess>
              <Fields />
              <SubmitButton>Agregar</SubmitButton>
            </ActionForm>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
