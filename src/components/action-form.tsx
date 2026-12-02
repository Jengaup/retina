"use client";
import { useActionState, useEffect, useRef } from "react";
import { Alert } from "@/components/ui/alert";
import type { ActionResult } from "@/lib/errors";

type Action = (prev: ActionResult<unknown> | null, formData: FormData) => Promise<ActionResult<unknown>>;

/**
 * Formulario para server actions: muestra errores con instrucciones y anuncia el resultado
 * a lectores de pantalla. Los datos nunca se guardan en el almacenamiento local.
 */
export function ActionForm({
  action,
  children,
  className,
  successMessage,
  resetOnSuccess = false,
  confirm,
}: {
  action: Action;
  children: React.ReactNode;
  className?: string;
  successMessage?: string;
  resetOnSuccess?: boolean;
  confirm?: string;
}) {
  const [state, formAction] = useActionState(action, null);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok && resetOnSuccess) ref.current?.reset();
  }, [state, resetOnSuccess]);
  return (
    <form
      ref={ref}
      action={formAction}
      className={className}
      onSubmit={(e) => {
        if (confirm && !window.confirm(confirm)) e.preventDefault();
      }}
    >
      {children}
      <div aria-live="polite" className="mt-3 empty:hidden">
        {state && !state.ok ? <Alert tone="danger">{state.error}</Alert> : null}
        {state?.ok && (state.message || successMessage) ? <Alert tone="success">{state.message ?? successMessage}</Alert> : null}
      </div>
    </form>
  );
}
