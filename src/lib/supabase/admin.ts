import "server-only";
import { createClient } from "@supabase/supabase-js";
import { publicEnv, serverEnv } from "@/lib/env";
import type { Database } from "./database.types";

/**
 * Cliente con service role. Omite RLS: úsese solo en el servidor, después de verificar
 * permisos con el cliente del usuario, y únicamente para operaciones del sistema
 * (registrar resultados del proveedor de IA, invitaciones).
 */
export function createAdminClient() {
  return createClient<Database>(publicEnv().NEXT_PUBLIC_SUPABASE_URL, serverEnv().SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
