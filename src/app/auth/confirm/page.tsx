"use client";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/browser";
import { Alert } from "@/components/ui/alert";

/** Acepta enlaces de invitación (token en el fragmento o token_hash) y lleva a crear contraseña. */
export default function ConfirmPage() {
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const supabase = createClient();
    const run = async () => {
      const hash = new URLSearchParams(window.location.hash.slice(1));
      const query = new URLSearchParams(window.location.search);
      let ok = false;
      if (hash.get("access_token") && hash.get("refresh_token")) {
        const { error } = await supabase.auth.setSession({ access_token: hash.get("access_token")!, refresh_token: hash.get("refresh_token")! });
        ok = !error;
      } else if (query.get("token_hash") && query.get("type")) {
        const { error } = await supabase.auth.verifyOtp({ token_hash: query.get("token_hash")!, type: query.get("type") as "invite" | "recovery" | "email" });
        ok = !error;
      }
      // Limpia los tokens de la URL antes de continuar.
      window.history.replaceState(null, "", "/auth/confirm");
      if (ok) window.location.replace("/auth/update-password?welcome=1");
      else setError("El enlace no es válido o expiró. Pida a su administrador una nueva invitación.");
    };
    void run();
  }, []);
  return (
    <main id="contenido" className="mx-auto max-w-md px-4 py-16">
      {error ? <Alert tone="danger">{error}</Alert> : <p role="status">Verificando enlace…</p>}
    </main>
  );
}
