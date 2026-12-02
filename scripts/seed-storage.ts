/**
 * Carga imágenes SINTÉTICAS en Supabase Storage para los estudios de demostración que
 * ya superaron la etapa de imágenes, y registra las filas eye_images correspondientes.
 * Uso: npm run seed:storage (después de `supabase db reset`).
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { config } from "dotenv";
import { createClient } from "@supabase/supabase-js";

config({ path: ".env.local" });
const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
if (!url || !key) throw new Error("Defina NEXT_PUBLIC_SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY en .env.local");
const admin = createClient(url, key, { auth: { persistSession: false } });

const dir = path.join(process.cwd(), "public", "demo-images");
const files = {
  right: readFileSync(path.join(dir, "fondo-od-demo.jpg")),
  left: readFileSync(path.join(dir, "fondo-oi-demo.jpg")),
  dark: readFileSync(path.join(dir, "fondo-oscuro-demo.jpg")),
};

async function main() {
  const { data: screenings, error } = await admin
    .from("screenings")
    .select("id, organization_id, status, operator_id, created_at, ai_assessments(overall_result)")
    .not("status", "in", "(draft,consent_pending,images_pending,cancelled)");
  if (error) throw error;
  let n = 0;
  for (const s of screenings ?? []) {
    const { count } = await admin.from("eye_images").select("id", { count: "exact", head: true }).eq("screening_id", s.id);
    if (count) continue;
    const ungradable = s.ai_assessments.some((a: { overall_result: string }) => a.overall_result === "ungradable");
    for (const eye of ["right", "left"] as const) {
      const bytes = ungradable && eye === "right" ? files.dark : files[eye];
      const storagePath = `${s.organization_id}/${s.id}/${eye}-demo.jpg`;
      const up = await admin.storage.from("retinal-images").upload(storagePath, bytes, { contentType: "image/jpeg", upsert: true });
      if (up.error) throw up.error;
      const ins = await admin.from("eye_images").insert({
        organization_id: s.organization_id,
        screening_id: s.id,
        eye,
        storage_path: storagePath,
        mime_type: "image/jpeg",
        size_bytes: bytes.length,
        width: 1024,
        height: 1024,
        sha256: createHash("sha256").update(bytes).digest("hex"),
        quality_flags: { demo: true, synthetic: true, warnings: [] },
        uploaded_by: s.operator_id,
        created_at: s.created_at,
      });
      if (ins.error) throw ins.error;
      n++;
    }
  }
  console.log(`Imágenes sintéticas cargadas: ${n}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
