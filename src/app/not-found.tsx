import Link from "next/link";
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert";

export default function NotFound() {
  return (
    <main id="contenido" className="mx-auto max-w-lg px-4 py-16">
      <Alert tone="info">
        <AlertTitle>Registro no encontrado</AlertTitle>
        <AlertDescription>
          No existe o no tiene acceso con su organización activa. Si trabaja con varias organizaciones, verifique cuál está seleccionada.
        </AlertDescription>
      </Alert>
      <Link href="/" className="mt-4 inline-block font-semibold text-primary underline underline-offset-4">Ir al inicio</Link>
    </main>
  );
}
