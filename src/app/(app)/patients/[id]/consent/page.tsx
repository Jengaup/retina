import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { ConsentForm } from "./consent-form";

export const metadata: Metadata = { title: "Consentimiento" };

export default async function ConsentPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ screening?: string }> }) {
  const { id } = await params;
  const { screening } = await searchParams;
  await requirePermission("consent.record");
  const supabase = await createClient();
  const { data: p } = await supabase.from("patients").select("id, first_name, last_name, preferred_language").eq("id", id).maybeSingle();
  if (!p) notFound();
  return (
    <>
      <PageHeader title="Consentimiento para cernimiento" description={`${p.first_name} ${p.last_name}`} />
      <ConsentForm patientId={p.id} screeningId={screening} defaultLanguage={p.preferred_language} defaultName={`${p.first_name} ${p.last_name}`} />
    </>
  );
}
