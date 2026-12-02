/** Convierte errores de Postgres/Supabase en mensajes claros para el personal. */
export function friendlyError(error: { message?: string; code?: string; hint?: string } | null | undefined): string {
  if (!error) return "Ocurrió un error inesperado. Intente nuevamente.";
  if (error.code === "42501") return "No tiene permiso para realizar esta acción con su rol actual.";
  if (error.code === "23505") return "Este registro ya existe. Revise los datos antes de continuar.";
  if (error.code === "P0002") return error.message || "No se encontró el registro solicitado.";
  if (error.code === "P0001" || error.code === "22023") return error.message || "La acción no es válida en este momento.";
  if (error.code === "23514") return "Algún dato no cumple con el formato requerido. Revise el formulario.";
  if (error.message?.includes("fetch failed") || error.message?.includes("Failed to fetch")) {
    return "No hay conexión con el servidor. Verifique su conexión e intente de nuevo.";
  }
  return "Ocurrió un error inesperado. Intente nuevamente. Si el problema continúa, contacte al administrador.";
}

export type ActionResult<T = undefined> =
  | { ok: true; data?: T; message?: string }
  | { ok: false; error: string; fieldErrors?: Record<string, string[]> };
