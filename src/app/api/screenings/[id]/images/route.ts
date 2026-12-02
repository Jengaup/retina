import { NextResponse, type NextRequest } from "next/server";
import { randomUUID } from "node:crypto";
import { createClient } from "@/lib/supabase/server";
import { sanitizeRetinalImage, ImageValidationError, MAX_IMAGE_BYTES } from "@/lib/images/sanitize";
import { friendlyError } from "@/lib/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "Estudio inválido" }, { status: 400 });

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Sesión expirada. Inicie sesión nuevamente." }, { status: 401 });

  const len = Number(request.headers.get("content-length") ?? 0);
  if (len > MAX_IMAGE_BYTES + 64 * 1024) {
    return NextResponse.json({ error: "El archivo supera 15 MB.", code: "too_large" }, { status: 413 });
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "No se recibió el archivo. Intente de nuevo." }, { status: 400 });
  }
  const eye = form.get("eye");
  const file = form.get("file");
  if (eye !== "right" && eye !== "left") return NextResponse.json({ error: "Indique el ojo." }, { status: 400 });
  if (!(file instanceof File)) return NextResponse.json({ error: "Seleccione una imagen." }, { status: 400 });

  // RLS: solo devuelve el estudio si el usuario puede verlo.
  const { data: screening } = await supabase.from("screenings").select("id, organization_id, status").eq("id", id).maybeSingle();
  if (!screening) return NextResponse.json({ error: "Estudio no encontrado." }, { status: 404 });
  if (!["images_pending", "ready_for_analysis"].includes(screening.status)) {
    return NextResponse.json({ error: "El estudio no está esperando imágenes." }, { status: 409 });
  }

  let clean;
  try {
    clean = await sanitizeRetinalImage(Buffer.from(await file.arrayBuffer()), file.type || null);
  } catch (e) {
    if (e instanceof ImageValidationError) return NextResponse.json({ error: e.message, code: e.code }, { status: 422 });
    return NextResponse.json({ error: "No se pudo procesar la imagen." }, { status: 422 });
  }

  const path = `${screening.organization_id}/${screening.id}/${eye}-${randomUUID()}.${clean.extension}`;
  const { error: upErr } = await supabase.storage
    .from("retinal-images")
    .upload(path, clean.bytes, { contentType: clean.mimeType, upsert: false, cacheControl: "no-store" });
  if (upErr) {
    return NextResponse.json({ error: "No se pudo guardar la imagen. Verifique la conexión e intente de nuevo." }, { status: 502 });
  }

  const { data: imageId, error: regErr } = await supabase.rpc("register_eye_image", {
    p_screening_id: screening.id,
    p_eye: eye,
    p_storage_path: path,
    p_mime_type: clean.mimeType,
    p_size_bytes: clean.bytes.length,
    p_width: clean.width,
    p_height: clean.height,
    p_sha256: clean.sha256,
    p_quality_flags: {
      ...clean.quality,
      metadata_removed: clean.metadataRemoved,
      reencoded: clean.reencoded,
      original_filename_discarded: true,
    },
  });
  if (regErr) return NextResponse.json({ error: friendlyError(regErr) }, { status: 409 });

  return NextResponse.json({
    imageId,
    sha256: clean.sha256,
    width: clean.width,
    height: clean.height,
    quality: clean.quality,
    metadataRemoved: clean.metadataRemoved,
  });
}
