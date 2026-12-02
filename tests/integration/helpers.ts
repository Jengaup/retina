import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import type { Database } from "@/lib/supabase/database.types";
import { sanitizeRetinalImage } from "@/lib/images/sanitize";

export type DB = SupabaseClient<Database>;
export const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL!;
export const ANON = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
export const PASSWORD = "RetinaDemo2026!";

export const id = (s: string) => {
  const h = createHash("md5").update(s).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
};
export const ORG_A = id("org-a");
export const ORG_B = id("org-b");
export const LOC_A1 = id("loc-a1");
export const PROV_A1 = id("prov-a1");

export const USERS = {
  adminA: "admin@montana.demo.test",
  coordA: "coordinadora@montana.demo.test",
  techA: "tecnico@montana.demo.test",
  tech2A: "tecnico2@montana.demo.test",
  revA: "revisor@montana.demo.test",
  adminB: "admin@costasur.demo.test",
  coordB: "coordinador@costasur.demo.test",
} as const;

const cache = new Map<string, DB>();
export async function signIn(email: string): Promise<DB> {
  if (cache.has(email)) return cache.get(email)!;
  const c = createClient<Database>(URL_, ANON, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await c.auth.signInWithPassword({ email, password: PASSWORD });
  if (error) throw error;
  cache.set(email, c);
  return c;
}
export const anon = () => createClient<Database>(URL_, ANON, { auth: { persistSession: false } });
export const admin = () =>
  createClient<Database>(URL_, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });

export async function userId(c: DB) {
  return (await c.auth.getUser()).data.user!.id;
}

/** Crea un paciente nuevo en la organización A con datos ficticios únicos. */
export async function newPatient(coord: DB, over: Partial<Database["public"]["Tables"]["patients"]["Insert"]> = {}) {
  const suffix = randomUUID().slice(0, 8);
  const { data, error } = await coord
    .from("patients")
    .insert({
      organization_id: ORG_A,
      first_name: `Prueba${suffix}`,
      last_name: "Integración Demo",
      date_of_birth: "1958-04-12",
      municipality: "Utuado",
      preferred_contact_method: "phone",
      preferred_language: "es",
      diabetes_confirmed: true,
      primary_location_id: LOC_A1,
      created_by: await userId(coord),
      ...over,
    })
    .select("id")
    .single();
  if (error) throw error;
  return data.id;
}

/** Lleva un estudio nuevo hasta images_pending (consentimiento e identidad). */
export async function screeningReadyForImages(coord: DB) {
  const patientId = await newPatient(coord);
  const { data: sid, error } = await coord.rpc("create_screening", { p_patient_id: patientId, p_location_id: LOC_A1 });
  if (error) throw error;
  await must(coord.rpc("confirm_screening_identity", { p_screening_id: sid! }));
  await must(
    coord.rpc("record_consent", {
      p_patient_id: patientId,
      p_screening_id: sid!,
      p_language: "es",
      p_document_version: "es-2026.1",
      p_signed_name: "Paciente Demo",
      p_accepts_reminders: true,
    }),
  );
  return { patientId, screeningId: sid! };
}

export async function uploadEye(c: DB, orgId: string, screeningId: string, eye: "right" | "left", file = eye === "right" ? "fondo-od-demo.jpg" : "fondo-oi-demo.jpg") {
  const clean = await sanitizeRetinalImage(readFileSync(`public/demo-images/${file}`), file.endsWith(".png") ? "image/png" : "image/jpeg");
  const path = `${orgId}/${screeningId}/${eye}-${randomUUID()}.${clean.extension}`;
  const up = await c.storage.from("retinal-images").upload(path, clean.bytes, { contentType: clean.mimeType });
  if (up.error) throw up.error;
  const { data, error } = await c.rpc("register_eye_image", {
    p_screening_id: screeningId,
    p_eye: eye,
    p_storage_path: path,
    p_mime_type: clean.mimeType,
    p_size_bytes: clean.bytes.length,
    p_width: clean.width,
    p_height: clean.height,
    p_sha256: clean.sha256,
    p_quality_flags: { ...clean.quality },
  });
  if (error) throw error;
  return { imageId: data!, path };
}

export async function must<T>(p: PromiseLike<{ data: T; error: unknown }>): Promise<NonNullable<T>> {
  const { data, error } = await p;
  if (error) throw error;
  return data as NonNullable<T>;
}

export async function statusOf(c: DB, screeningId: string) {
  const { data } = await c.from("screenings").select("status").eq("id", screeningId).single();
  return data?.status;
}
