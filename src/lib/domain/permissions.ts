import type { Database } from "@/lib/supabase/database.types";

export type AppRole = Database["public"]["Enums"]["app_role"];

/**
 * Permisos de la interfaz. Solo ocultan acciones; la autorización real
 * se aplica en la base de datos (RLS y funciones con verificación de rol).
 */
const MATRIX = {
  "patients.view_all": ["org_admin", "coordinator", "reviewer"],
  "patients.create": ["org_admin", "coordinator"],
  "patients.edit": ["org_admin", "coordinator"],
  "consent.record": ["org_admin", "coordinator", "technician"],
  "consent.withdraw": ["org_admin", "coordinator"],
  "events.manage": ["org_admin", "coordinator"],
  "screenings.capture": ["org_admin", "coordinator", "technician"],
  "screenings.cancel": ["org_admin", "coordinator"],
  "screenings.review": ["reviewer"],
  "referrals.view": ["org_admin", "coordinator", "reviewer"],
  "referrals.manage": ["org_admin", "coordinator"],
  "dashboard.view": ["org_admin", "coordinator", "reviewer"],
  "reports.view": ["org_admin", "coordinator"],
  "reports.export": ["org_admin", "coordinator"],
  "admin.members": ["org_admin"],
  "admin.locations": ["org_admin"],
  "admin.providers": ["org_admin"],
  "admin.integrations": ["org_admin"],
  "audit.view": ["org_admin"],
} as const satisfies Record<string, readonly AppRole[]>;

export type Permission = keyof typeof MATRIX;

export function can(role: AppRole | null | undefined, permission: Permission): boolean {
  if (!role) return false;
  return (MATRIX[permission] as readonly AppRole[]).includes(role);
}

export function homePathFor(role: AppRole): string {
  return role === "technician" ? "/worklist" : "/dashboard";
}
