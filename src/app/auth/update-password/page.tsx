"use client";
import { useState } from "react";
import { createClient } from "@/lib/supabase/browser";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { Alert } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default function UpdatePasswordPage() {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <main id="contenido" className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-4 py-8">
      <Card>
        <CardHeader>
          <CardTitle as="h1">Crear nueva contraseña</CardTitle>
        </CardHeader>
        <CardContent>
          <form
            className="flex flex-col gap-4"
            onSubmit={async (e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              const pw = String(fd.get("password") ?? "");
              const confirm = String(fd.get("confirm") ?? "");
              if (pw.length < 10) return setError("La contraseña debe tener al menos 10 caracteres.");
              if (pw !== confirm) return setError("Las contraseñas no coinciden.");
              setBusy(true);
              const supabase = createClient();
              const { error } = await supabase.auth.updateUser({ password: pw });
              setBusy(false);
              if (error) return setError("No se pudo actualizar la contraseña. El enlace pudo haber expirado.");
              await supabase.auth.signOut();
              window.location.assign("/login?reason=password_updated");
            }}
          >
            <Field id="password" label="Nueva contraseña" hint="Mínimo 10 caracteres." required>
              {(p) => <Input {...p} name="password" type="password" autoComplete="new-password" />}
            </Field>
            <Field id="confirm" label="Confirme la contraseña" required>
              {(p) => <Input {...p} name="confirm" type="password" autoComplete="new-password" />}
            </Field>
            {error ? <Alert tone="danger">{error}</Alert> : null}
            <Button type="submit" size="lg" disabled={busy}>
              {busy ? "Guardando…" : "Guardar contraseña"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
