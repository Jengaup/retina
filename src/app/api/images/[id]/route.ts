import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { logSensitiveAccess } from "@/lib/audit";
import { serverEnv } from "@/lib/env";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Entrega una imagen de retina mediante URL firmada de corta duración.
 * Cada acceso queda registrado en la auditoría. Nunca se generan URLs públicas.
 */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return NextResponse.json({ error: "Imagen inválida" }, { status: 400 });
  const supabase = await createClient();
  const { data: img } = await supabase
    .from("eye_images")
    .select("id, organization_id, screening_id, eye, storage_bucket, storage_path")
    .eq("id", id)
    .maybeSingle();
  if (!img) return NextResponse.json({ error: "No encontrada" }, { status: 404 });

  await logSensitiveAccess(supabase, {
    organizationId: img.organization_id,
    action: "view.eye_image",
    entityType: "eye_images",
    entityId: img.id,
    details: { screening_id: img.screening_id, eye: img.eye },
  });

  const { data, error } = await supabase.storage.from(img.storage_bucket).createSignedUrl(img.storage_path, serverEnv().SIGNED_URL_TTL_SECONDS);
  if (error || !data) return NextResponse.json({ error: "No disponible" }, { status: 404 });

  // El navegador del usuario debe alcanzar la URL pública de Supabase.
  return NextResponse.redirect(data.signedUrl, { status: 302, headers: { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
}
