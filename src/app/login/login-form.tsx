"use client";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/browser";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { Alert } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const schema = z.object({
  email: z.email("Escriba un correo electrónico válido"),
  password: z.string().min(1, "Escriba su contraseña"),
});
type Values = z.infer<typeof schema>;

const DEMO_USERS = [
  ["admin@montana.demo.test", "Administrador"],
  ["coordinadora@montana.demo.test", "Coordinadora"],
  ["tecnico@montana.demo.test", "Técnico"],
  ["revisor@montana.demo.test", "Revisor clínico"],
  ["admin@costasur.demo.test", "Admin (otra organización)"],
] as const;

export function LoginForm({ next, notice, showDemo }: { next: string; notice?: string; showDemo: boolean }) {
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, setValue, formState } = useForm<Values>({ resolver: zodResolver(schema) });

  const onSubmit = handleSubmit(async (values) => {
    setError(null);
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithPassword(values);
    if (error) {
      setError(
        error.message.includes("fetch")
          ? "No hay conexión con el servidor. Verifique su conexión."
          : "Correo o contraseña incorrectos. Verifique e intente de nuevo.",
      );
      return;
    }
    window.location.assign(next);
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">Iniciar sesión</CardTitle>
      </CardHeader>
      <CardContent>
        {notice ? <Alert tone="info" className="mb-4">{notice}</Alert> : null}
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
          <Field id="email" label="Correo electrónico" error={formState.errors.email?.message} required>
            {(p) => <Input {...p} type="email" autoComplete="username" inputMode="email" {...register("email")} />}
          </Field>
          <Field id="password" label="Contraseña" error={formState.errors.password?.message} required>
            {(p) => <Input {...p} type="password" autoComplete="current-password" {...register("password")} />}
          </Field>
          {error ? <Alert tone="danger">{error}</Alert> : null}
          <Button type="submit" size="lg" disabled={formState.isSubmitting}>
            {formState.isSubmitting ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
            {formState.isSubmitting ? "Entrando…" : "Entrar"}
          </Button>
          <Link href="/forgot-password" className="text-center font-semibold text-primary underline underline-offset-4">
            ¿Olvidó su contraseña?
          </Link>
        </form>
        {showDemo ? (
          <div className="mt-6 rounded-lg border border-border bg-muted p-3 text-sm">
            <p className="font-semibold">Usuarios de demostración (contraseña: RetinaDemo2026!)</p>
            <ul className="mt-2 flex flex-col gap-1">
              {DEMO_USERS.map(([email, role]) => (
                <li key={email}>
                  <button
                    type="button"
                    className="min-h-11 w-full rounded-md px-2 text-left hover:bg-card"
                    onClick={() => {
                      setValue("email", email);
                      setValue("password", "RetinaDemo2026!");
                    }}
                  >
                    <span className="font-semibold">{role}:</span> {email}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
