"use client";
import { useFormStatus } from "react-dom";
import { Loader2 } from "lucide-react";
import { Button, type ButtonProps } from "@/components/ui/button";
import { useOnline } from "@/components/connectivity";

/** Botón de envío con indicador de progreso; se desactiva sin conexión para evitar envíos fallidos. */
export function SubmitButton({ children, pendingText = "Guardando…", ...props }: ButtonProps & { pendingText?: string }) {
  const { pending } = useFormStatus();
  const online = useOnline();
  return (
    <Button type="submit" disabled={pending || !online || props.disabled} aria-disabled={pending || !online} {...props}>
      {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
      {pending ? pendingText : children}
    </Button>
  );
}
