"use server";
import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { publicEnv } from "@/lib/env";
import { inviteSchema } from "@/lib/domain/schemas";
import { getRetinalAIProvider } from "@/lib/ai/registry";
import { friendlyError, type ActionResult } from "@/lib/errors";
import type { Database } from "@/lib/supabase/database.types";

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
type E = Database["public"]["Enums"];

export async function inviteMember(_prev: unknown, fd: FormData): Promise<ActionResult> {
  const ctx = await requirePermission("admin.members");
  const parsed = inviteSchema.safeParse({ email: str(fd, "email").toLowerCase(), full_name: str(fd, "full_name"), role: str(fd, "role") });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Revise el formulario." };
  const { email, full_name, role } = parsed.data;
  const admin = createAdminClient();

  // Si el usuario ya existe, solo se agrega a la organización.
  let userId: string | null = null;
  const { data: existing } = await admin.from("profiles").select("id").eq("email", email).maybeSingle();
  if (existing) userId = existing.id;
  else {
    const { data, error } = await admin.auth.admin.inviteUserByEmail(email, {
      data: { full_name },
      redirectTo: `${publicEnv().NEXT_PUBLIC_SITE_URL}/auth/confirm`,
    });
    if (error || !data.user) return { ok: false, error: "No se pudo enviar la invitación. Verifique el correo." };
    userId = data.user.id;
  }
  // El alta se hace con la sesión del administrador para que la auditoría registre al actor real.
  const supabase = await createClient();
  const { error } = await supabase.rpc("add_organization_member", { p_organization_id: ctx.active.organization_id, p_user_id: userId, p_role: role });
  if (error) return { ok: false, error: error.code === "23505" ? "Este usuario ya pertenece a la organización." : friendlyError(error) };
  revalidatePath("/admin");
  return { ok: true, message: existing ? "Usuario agregado a la organización." : "Invitación enviada por correo." };
}

export async function setMemberRole(_prev: unknown, fd: FormData): Promise<ActionResult> {
  await requirePermission("admin.members");
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_member_role", {
    p_member_id: str(fd, "member_id"),
    p_role: str(fd, "role") as E["app_role"],
    p_active: fd.get("active") === "on",
  });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/admin");
  return { ok: true, message: "Miembro actualizado." };
}

export async function saveLocation(_prev: unknown, fd: FormData): Promise<ActionResult> {
  const ctx = await requirePermission("admin.locations");
  const supabase = await createClient();
  const row = { name: str(fd, "name"), kind: str(fd, "kind") as E["location_kind"], municipality: str(fd, "municipality"), address: str(fd, "address") || null };
  if (row.name.length < 2 || row.municipality.length < 2) return { ok: false, error: "Indique nombre y municipio." };
  const id = str(fd, "id");
  const { error } = id
    ? await supabase.from("locations").update(row).eq("id", id)
    : await supabase.from("locations").insert({ ...row, organization_id: ctx.active.organization_id });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/admin/locations");
  return { ok: true, message: "Ubicación guardada." };
}

export async function saveProvider(_prev: unknown, fd: FormData): Promise<ActionResult> {
  const ctx = await requirePermission("admin.providers");
  const supabase = await createClient();
  const row = {
    name: str(fd, "name"),
    specialty: str(fd, "specialty") as E["provider_specialty"],
    phone: str(fd, "phone") || null,
    address: str(fd, "address") || null,
    municipality: str(fd, "municipality") || null,
    active: fd.get("active") === "on",
  };
  if (row.name.length < 2) return { ok: false, error: "Indique el nombre." };
  const id = str(fd, "id");
  const { error } = id
    ? await supabase.from("referral_providers").update(row).eq("id", id)
    : await supabase.from("referral_providers").insert({ ...row, organization_id: ctx.active.organization_id });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/admin/providers");
  return { ok: true, message: "Proveedor guardado." };
}

export async function validateAiProvider(_prev: unknown, fd: FormData): Promise<ActionResult> {
  await requirePermission("admin.integrations");
  const provider = getRetinalAIProvider(str(fd, "provider_key") || "mock");
  const res = await provider.validateConfiguration();
  return res.ok ? { ok: true, message: res.messages.join(" ") } : { ok: false, error: res.messages.join(" ") };
}
