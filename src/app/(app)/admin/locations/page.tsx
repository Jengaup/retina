import type { Metadata } from "next";
import { requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { LOCATION_KIND_LABELS, PR_MUNICIPALITIES } from "@/lib/domain/labels";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, NativeSelect } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/submit-button";
import { saveLocation } from "../actions";

export const metadata: Metadata = { title: "Ubicaciones" };

function LocationFields({ l }: { l?: { id: string; name: string; kind: string; municipality: string; address: string | null } }) {
  const p = l?.id ?? "new";
  return (
    <>
      {l ? <input type="hidden" name="id" value={l.id} /> : null}
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`name-${p}`}>Nombre</Label>
        <Input id={`name-${p}`} name="name" defaultValue={l?.name} required />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`kind-${p}`}>Tipo</Label>
        <NativeSelect id={`kind-${p}`} name="kind" defaultValue={l?.kind ?? "primary_clinic"}>
          {Object.entries(LOCATION_KIND_LABELS).map(([k, v]) => (
            <option key={k} value={k}>{v}</option>
          ))}
        </NativeSelect>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`mun-${p}`}>Municipio</Label>
        <NativeSelect id={`mun-${p}`} name="municipality" defaultValue={l?.municipality ?? ""} required>
          <option value="">Seleccione…</option>
          {PR_MUNICIPALITIES.map((m) => (
            <option key={m} value={m}>{m}</option>
          ))}
        </NativeSelect>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`addr-${p}`}>Dirección</Label>
        <Input id={`addr-${p}`} name="address" defaultValue={l?.address ?? ""} />
      </div>
    </>
  );
}

export default async function LocationsPage() {
  const ctx = await requirePermission("admin.locations");
  const supabase = await createClient();
  const { data } = await supabase.from("locations").select("*").eq("organization_id", ctx.active.organization_id).is("deleted_at", null).order("name");
  return (
    <>
      <PageHeader title="Ubicaciones y clínicas" />
      <div className="flex flex-col gap-4">
        {data?.map((l) => (
          <Card key={l.id}>
            <CardContent className="pt-5">
              <ActionForm action={saveLocation} className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <LocationFields l={l} />
                <SubmitButton variant="outline">Guardar</SubmitButton>
              </ActionForm>
            </CardContent>
          </Card>
        ))}
        <Card>
          <CardHeader>
            <CardTitle>Nueva ubicación</CardTitle>
          </CardHeader>
          <CardContent>
            <ActionForm action={saveLocation} className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-5" resetOnSuccess>
              <LocationFields />
              <SubmitButton>Agregar</SubmitButton>
            </ActionForm>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
