import Link from "next/link";
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert";

export default function Forbidden() {
  return (
    <main id="contenido" className="mx-auto max-w-lg px-4 py-16">
      <Alert tone="warning">
        <AlertTitle>No tiene acceso a esta sección</AlertTitle>
        <AlertDescription>Su rol actual no permite ver esta página. Si cree que es un error, contacte al administrador de su organización.</AlertDescription>
      </Alert>
      <Link href="/" className="mt-4 inline-block font-semibold text-primary underline underline-offset-4">Ir al inicio</Link>
    </main>
  );
}
