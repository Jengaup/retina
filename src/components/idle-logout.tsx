"use client";
import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/browser";

/** Cierra la sesión tras un período de inactividad (dispositivos compartidos en clínicas). */
export function IdleLogout({ minutes }: { minutes: number }) {
  const [warning, setWarning] = useState(false);
  const last = useRef(0);

  useEffect(() => {
    last.current = Date.now();
    const bump = () => {
      last.current = Date.now();
      setWarning(false);
    };
    const events = ["pointerdown", "keydown", "scroll", "touchstart"] as const;
    events.forEach((e) => window.addEventListener(e, bump, { passive: true }));
    const id = setInterval(async () => {
      const idle = Date.now() - last.current;
      if (idle > minutes * 60_000) {
        clearInterval(id);
        await createClient().auth.signOut();
        window.location.href = "/login?reason=idle";
      } else if (idle > (minutes - 2) * 60_000) {
        setWarning(true);
      }
    }, 15_000);
    return () => {
      clearInterval(id);
      events.forEach((e) => window.removeEventListener(e, bump));
    };
  }, [minutes]);

  if (!warning) return null;
  return (
    <div role="alertdialog" aria-live="assertive" className="fixed bottom-4 left-4 right-4 z-50 mx-auto max-w-md rounded-lg border-2 border-warning bg-warning-bg p-4 text-warning shadow-lg">
      Su sesión se cerrará pronto por inactividad. Toque la pantalla para continuar.
    </div>
  );
}
