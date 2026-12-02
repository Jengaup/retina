import type { Metadata } from "next";
import { requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/submit-button";
import { todayISO } from "@/lib/utils";
import { createEvent } from "../actions";

export const metadata: Metadata = { title: "Nueva jornada" };

export default async function NewEventPage() {
  const ctx = await requirePermission("events.manage");
  const supabase = await createClient();
  const { data: locations } = await supabase.from("locations").select("id, name, municipality").eq("organization_id", ctx.active.organization_id).is("deleted_at", null).order("name");
  return (
    <>
      <PageHeader title="Nueva jornada de cernimiento" />
      <Card>
        <CardContent className="pt-5">
          <ActionForm action={createEvent} className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5 sm:col-span-2">
              <Label htmlFor="name">Nombre</Label>
              <Input id="name" name="name" required placeholder="Ej. Jornada Centro Comunitario" />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="location_id">Ubicación</Label>
              <NativeSelect id="location_id" name="location_id" required defaultValue={ctx.active.default_location_id ?? ""}>
                <option value="">Seleccione…</option>
                {locations?.map((l) => (
                  <option key={l.id} value={l.id}>{l.name} ({l.municipality})</option>
                ))}
              </NativeSelect>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="event_date">Fecha</Label>
              <Input id="event_date" name="event_date" type="date" required defaultValue={todayISO()} />
            </div>
            <div className="flex flex-col gap-1.5 sm:col-span-2">
              <Label htmlFor="notes">Notas logísticas (sin información clínica)</Label>
              <Textarea id="notes" name="notes" maxLength={2000} />
            </div>
            <div className="sm:col-span-2">
              <SubmitButton size="lg">Crear jornada</SubmitButton>
            </div>
          </ActionForm>
        </CardContent>
      </Card>
    </>
  );
}
