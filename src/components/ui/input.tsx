import * as React from "react";
import { cn } from "@/lib/utils";

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(({ className, type, ...props }, ref) => (
  <input
    type={type}
    ref={ref}
    className={cn(
      "flex min-h-11 w-full rounded-lg border-2 border-input bg-card px-3 py-2 text-base placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-60 aria-[invalid=true]:border-destructive",
      className,
    )}
    {...props}
  />
));
Input.displayName = "Input";

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(({ className, ...props }, ref) => (
  <textarea
    ref={ref}
    className={cn("flex min-h-24 w-full rounded-lg border-2 border-input bg-card px-3 py-2 text-base placeholder:text-muted-foreground aria-[invalid=true]:border-destructive", className)}
    {...props}
  />
));
Textarea.displayName = "Textarea";

/** Select nativo: mejor soporte en móviles y lectores de pantalla. */
export const NativeSelect = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(({ className, ...props }, ref) => (
  <select
    ref={ref}
    className={cn("flex min-h-11 w-full rounded-lg border-2 border-input bg-card px-3 py-2 text-base aria-[invalid=true]:border-destructive", className)}
    {...props}
  />
));
NativeSelect.displayName = "NativeSelect";
