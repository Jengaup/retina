import type { Metadata } from "next";
import { requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { PatientForm } from "../patient-form";

export const metadata: Metadata = { title: "Registrar paciente" };

export default async function NewPatientPage() {
  const ctx = await requirePermission("patients.create");
  const supabase = await createClient();
  const { data: locations } = await supabase
    .from("locations")
    .select("id, name")
    .eq("organization_id", ctx.active.organization_id)
    .is("deleted_at", null)
    .order("name");
  return (
    <>
      <PageHeader title="Registrar paciente" description="Use solo los datos mínimos necesarios. Antes de crear el registro se buscan posibles duplicados." />
      <PatientForm mode="create" locations={locations ?? []} defaults={{ primary_location_id: ctx.active.default_location_id ?? undefined }} />
    </>
  );
}
