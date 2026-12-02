import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";

/** Registra lecturas sensibles, descargas y exportaciones (las modificaciones se auditan con triggers). */
export async function logSensitiveAccess(
  supabase: SupabaseClient<Database>,
  params: { organizationId: string; action: `view.${string}` | `export.${string}` | `download.${string}`; entityType: string; entityId: string; details?: Json },
) {
  const { error } = await supabase.rpc("log_sensitive_access", {
    p_organization_id: params.organizationId,
    p_action: params.action,
    p_entity_type: params.entityType,
    p_entity_id: params.entityId,
    p_details: params.details ?? {},
  });
  if (error) {
    // La auditoría es obligatoria: si falla, no se entrega la información.
    throw new Error("No se pudo registrar la auditoría del acceso.");
  }
}
