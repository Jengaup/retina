import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { PatientForm } from "../../patient-form";

export const metadata: Metadata = { title: "Editar paciente" };

export default async function EditPatientPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requirePermission("patients.edit");
  const supabase = await createClient();
  const [{ data: p }, { data: locations }] = await Promise.all([
    supabase.from("patients").select("*").eq("id", id).eq("organization_id", ctx.active.organization_id).maybeSingle(),
    supabase.from("locations").select("id, name").eq("organization_id", ctx.active.organization_id).is("deleted_at", null).order("name"),
  ]);
  if (!p) notFound();
  return (
    <>
      <PageHeader title={`Editar: ${p.first_name} ${p.last_name}`} description="Los cambios quedan registrados en la auditoría." />
      <PatientForm
        mode="edit"
        patientId={p.id}
        locations={locations ?? []}
        defaults={{
          first_name: p.first_name,
          last_name: p.last_name,
          date_of_birth: p.date_of_birth,
          medical_record_number: p.medical_record_number ?? "",
          sex: p.sex ?? undefined,
          phone: p.phone ?? "",
          preferred_contact_method: p.preferred_contact_method,
          municipality: p.municipality,
          preferred_language: p.preferred_language,
          primary_location_id: p.primary_location_id ?? "",
          diabetes_confirmed: p.diabetes_confirmed,
          last_retinal_exam_date: p.last_retinal_exam_date ?? "",
          needs_transport: p.needs_transport,
        }}
      />
    </>
  );
}
