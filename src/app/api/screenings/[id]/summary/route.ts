import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getSessionContext } from "@/lib/auth/session";
import { logSensitiveAccess } from "@/lib/audit";
import { buildScreeningSummaryPdf } from "@/lib/pdf/summary";
import { DECISION_LABELS, PRIORITY_LABELS, QUALITY_LABELS, REFERRAL_STATUS_LABELS, RESULT_LABELS } from "@/lib/domain/labels";
import { formatDate, formatDateTime } from "@/lib/utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.guid().safeParse(id).success) return NextResponse.json({ error: "Estudio inválido" }, { status: 400 });
  const ctx = await getSessionContext();
  if (!ctx) return NextResponse.json({ error: "Sesión expirada" }, { status: 401 });
  const supabase = await createClient();

  const { data: s } = await supabase
    .from("screenings")
    .select(
      "id, organization_id, created_at, camera_model, camera_serial, organizations(name, is_demo), locations(name), patients(first_name, last_name, date_of_birth, medical_record_number), ai_assessments(*), clinical_reviews(decision, observations, reviewed_at, reviewer_id, created_at)",
    )
    .eq("id", id)
    .maybeSingle();
  if (!s || !s.patients) return NextResponse.json({ error: "No encontrado" }, { status: 404 });

  const ai = [...s.ai_assessments].sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  const review = [...s.clinical_reviews].sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  const { data: reviewer } = review ? await supabase.from("profiles").select("full_name").eq("id", review.reviewer_id).maybeSingle() : { data: null };
  const { data: referral } = await supabase
    .from("referrals")
    .select("status, priority, referral_providers(name)")
    .eq("screening_id", id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  await logSensitiveAccess(supabase, { organizationId: s.organization_id, action: "download.screening_summary_pdf", entityType: "screenings", entityId: s.id });

  const pdf = await buildScreeningSummaryPdf({
    organizationName: s.organizations?.name ?? "",
    isDemo: s.organizations?.is_demo ?? true,
    patient: { name: `${s.patients.first_name} ${s.patients.last_name}`, dateOfBirth: formatDate(s.patients.date_of_birth), mrn: s.patients.medical_record_number },
    screening: { id: s.id, date: formatDateTime(s.created_at), location: s.locations?.name ?? "", camera: [s.camera_model, s.camera_serial].filter(Boolean).join(" · ") || null },
    ai: ai
      ? {
          resultTitle: RESULT_LABELS[ai.overall_result].title,
          resultDescription: RESULT_LABELS[ai.overall_result].description,
          rightEye: `${ai.right_eye_result ? RESULT_LABELS[ai.right_eye_result].title : "—"} (calidad: ${ai.right_eye_quality ? QUALITY_LABELS[ai.right_eye_quality] : "—"})`,
          leftEye: `${ai.left_eye_result ? RESULT_LABELS[ai.left_eye_result].title : "—"} (calidad: ${ai.left_eye_quality ? QUALITY_LABELS[ai.left_eye_quality] : "—"})`,
          provider: ai.provider,
          modelVersion: ai.model_version,
          analyzedAt: formatDateTime(ai.analyzed_at),
          limitations: ai.limitations,
          recommendation: ai.operational_recommendation,
          isSimulated: ai.is_simulated,
        }
      : null,
    review: review
      ? { decision: DECISION_LABELS[review.decision], reviewer: reviewer?.full_name ?? "Revisor", reviewedAt: formatDateTime(review.reviewed_at), observations: review.observations }
      : null,
    referral: referral
      ? { status: REFERRAL_STATUS_LABELS[referral.status], priority: PRIORITY_LABELS[referral.priority], provider: referral.referral_providers?.name ?? null }
      : null,
    generatedAt: formatDateTime(new Date()),
    generatedBy: ctx.fullName,
  });

  return new NextResponse(Buffer.from(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="resumen-cernimiento-demo-${s.id.slice(0, 8)}.pdf"`,
      "Cache-Control": "no-store",
    },
  });
}
