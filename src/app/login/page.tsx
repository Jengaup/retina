import type { Metadata } from "next";
import { LoginForm } from "./login-form";
import { MvpBanner } from "@/components/mvp-banner";

export const metadata: Metadata = { title: "Iniciar sesión" };

const REASONS: Record<string, string> = {
  idle: "Su sesión se cerró por inactividad. Inicie sesión nuevamente.",
  no_membership: "Su usuario no pertenece a ninguna organización activa. Contacte a su administrador.",
  signed_out: "Cerró sesión correctamente.",
  password_updated: "Contraseña actualizada. Inicie sesión con su nueva contraseña.",
  link_invalid: "El enlace no es válido o expiró. Solicite uno nuevo.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const notice = REASONS[sp.reason ?? sp.error ?? ""];
  const next = sp.next && sp.next.startsWith("/") && !sp.next.startsWith("//") ? sp.next : "/";
  return (
    <>
      <MvpBanner />
      <main id="contenido" className="mx-auto flex min-h-[80dvh] max-w-md flex-col justify-center px-4 py-8">
        <div className="mb-6 text-center">
          <h1 className="text-3xl font-bold text-primary">RetinaRural PR</h1>
          <p className="mt-1 text-muted-foreground">Coordinación de cernimientos de retina</p>
        </div>
        <LoginForm next={next} notice={notice} showDemo={process.env.NEXT_PUBLIC_DEMO_MODE === "true"} />
      </main>
    </>
  );
}
