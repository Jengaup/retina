"use client";
import { useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/browser";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { Alert } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default function ForgotPasswordPage() {
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <main id="contenido" className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-4 py-8">
      <Card>
        <CardHeader>
          <CardTitle as="h1">Recuperar acceso</CardTitle>
        </CardHeader>
        <CardContent>
          {sent ? (
            <Alert tone="success">
              Si el correo está registrado, recibirá un enlace para crear una nueva contraseña. Revise su bandeja de entrada.
            </Alert>
          ) : (
            <form
              className="flex flex-col gap-4"
              onSubmit={async (e) => {
                e.preventDefault();
                setBusy(true);
                setError(null);
                const email = String(new FormData(e.currentTarget).get("email") ?? "");
                const { error } = await createClient().auth.resetPasswordForEmail(email, {
                  redirectTo: `${window.location.origin}/auth/callback?next=/auth/update-password`,
                });
                setBusy(false);
                // Respuesta neutral para no revelar si el correo existe.
                if (error && error.message.includes("fetch")) setError("No hay conexión. Intente nuevamente.");
                else setSent(true);
              }}
            >
              <Field id="email" label="Correo electrónico" required>
                {(p) => <Input {...p} name="email" type="email" autoComplete="email" required />}
              </Field>
              {error ? <Alert tone="danger">{error}</Alert> : null}
              <Button type="submit" size="lg" disabled={busy}>
                {busy ? "Enviando…" : "Enviar enlace"}
              </Button>
            </form>
          )}
          <Link href="/login" className="mt-4 block text-center font-semibold text-primary underline underline-offset-4">
            Volver a iniciar sesión
          </Link>
        </CardContent>
      </Card>
    </main>
  );
}
