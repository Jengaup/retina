import { FlaskConical } from "lucide-react";

export function MvpBanner() {
  return (
    <div className="bg-warning-bg border-b border-warning/40 px-4 py-2 text-sm text-warning" role="note">
      <p className="mx-auto flex max-w-6xl items-start gap-2">
        <FlaskConical className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <span>
          <strong>MVP de demostración.</strong> No use con pacientes reales hasta completar validación clínica, regulatoria, contractual y de seguridad.
          Herramienta de cernimiento y coordinación: no emite diagnósticos.
        </span>
      </p>
    </div>
  );
}
