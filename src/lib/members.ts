import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

type Role = Database["public"]["Enums"]["app_role"];

export interface MemberWithName {
  id: string;
  user_id: string;
  role: Role;
  active: boolean;
  full_name: string;
  email: string | null;
}

export async function getMembersWithNames(supabase: SupabaseClient<Database>, orgId: string, role?: Role, onlyActive = true): Promise<MemberWithName[]> {
  let q = supabase.from("organization_members").select("id, user_id, role, active").eq("organization_id", orgId);
  if (role) q = q.eq("role", role);
  if (onlyActive) q = q.eq("active", true);
  const { data: members } = await q;
  if (!members?.length) return [];
  const { data: profiles } = await supabase.from("profiles").select("id, full_name, email").in("id", members.map((m) => m.user_id));
  return members
    .map((m) => {
      const p = profiles?.find((x) => x.id === m.user_id);
      return { ...m, full_name: p?.full_name || p?.email || "Usuario", email: p?.email ?? null };
    })
    .sort((a, b) => a.full_name.localeCompare(b.full_name));
}
