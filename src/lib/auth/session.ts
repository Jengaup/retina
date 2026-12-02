import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { can, type AppRole, type Permission } from "@/lib/domain/permissions";

export const ORG_COOKIE = "rr_org";

export interface Membership {
  id: string;
  organization_id: string;
  organization_name: string;
  is_demo: boolean;
  role: AppRole;
  default_location_id: string | null;
}

export interface SessionContext {
  userId: string;
  email: string | null;
  fullName: string;
  memberships: Membership[];
  active: Membership;
}

/** Contexto de sesión por solicitud (usuario, organización activa y rol). */
export const getSessionContext = cache(async (): Promise<SessionContext | null> => {
  const supabase = await createClient();
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return null;

  const [{ data: members }, { data: profile }] = await Promise.all([
    supabase
      .from("organization_members")
      .select("id, organization_id, role, default_location_id, active, organizations(name, is_demo)")
      .eq("user_id", user.id)
      .eq("active", true),
    supabase.from("profiles").select("full_name").eq("id", user.id).maybeSingle(),
  ]);

  const memberships: Membership[] = (members ?? [])
    .filter((m) => m.organizations)
    .map((m) => ({
      id: m.id,
      organization_id: m.organization_id,
      organization_name: m.organizations!.name,
      is_demo: m.organizations!.is_demo,
      role: m.role,
      default_location_id: m.default_location_id,
    }));
  if (memberships.length === 0) return null;

  const cookieStore = await cookies();
  const preferred = cookieStore.get(ORG_COOKIE)?.value;
  const active = memberships.find((m) => m.organization_id === preferred) ?? memberships[0]!;

  return {
    userId: user.id,
    email: user.email ?? null,
    fullName: profile?.full_name || user.email || "Usuario",
    memberships,
    active,
  };
});

export async function requireSession(): Promise<SessionContext> {
  const ctx = await getSessionContext();
  if (!ctx) redirect("/login?error=no_membership");
  return ctx;
}

export async function requirePermission(permission: Permission): Promise<SessionContext> {
  const ctx = await requireSession();
  if (!can(ctx.active.role, permission)) redirect("/forbidden");
  return ctx;
}
