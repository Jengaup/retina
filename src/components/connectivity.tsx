"use client";
import { createContext, useContext, useEffect, useState } from "react";
import { Wifi, WifiOff, Signal } from "lucide-react";
import { cn } from "@/lib/utils";

type ConnState = "online" | "offline" | "slow";
const Ctx = createContext<ConnState>("online");

export function ConnectivityProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<ConnState>("online");

  // Señal de que la interfaz ya es interactiva (útil para pruebas automatizadas y lectores de pantalla).
  useEffect(() => {
    document.documentElement.dataset.hydrated = "true";
  }, []);

  useEffect(() => {
    let cancelled = false;
    const check = async () => {
      if (!navigator.onLine) {
        setState("offline");
        return;
      }
      const started = performance.now();
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 8000);
        const res = await fetch("/api/health", { cache: "no-store", signal: ctrl.signal });
        clearTimeout(timer);
        if (cancelled) return;
        if (!res.ok) setState("offline");
        else setState(performance.now() - started > 2500 ? "slow" : "online");
      } catch {
        if (!cancelled) setState("offline");
      }
    };
    void check();
    const id = setInterval(check, 30000);
    const on = () => void check();
    const off = () => setState("offline");
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      cancelled = true;
      clearInterval(id);
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  return <Ctx.Provider value={state}>{children}</Ctx.Provider>;
}

export function useConnectivity() {
  return useContext(Ctx);
}
export function useOnline() {
  return useContext(Ctx) !== "offline";
}

export function ConnectivityIndicator() {
  const state = useConnectivity();
  const Icon = state === "offline" ? WifiOff : state === "slow" ? Signal : Wifi;
  const label = state === "offline" ? "Sin conexión" : state === "slow" ? "Conexión lenta" : "En línea";
  return (
    <span
      role="status"
      aria-live="polite"
      data-connectivity={state}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-sm font-semibold",
        state === "offline" ? "bg-attention-bg text-destructive" : state === "slow" ? "bg-warning-bg text-warning" : "bg-success-bg text-success",
      )}
    >
      <Icon className="size-4" aria-hidden="true" />
      {label}
    </span>
  );
}

export function OfflineNotice() {
  const state = useConnectivity();
  if (state !== "offline") return null;
  return (
    <div role="alert" className="bg-attention-bg border-b-2 border-destructive/40 px-4 py-3 text-sm text-destructive">
      <strong>Sin conexión.</strong> Las acciones están deshabilitadas hasta recuperar la conexión. Por seguridad, la aplicación no guarda datos médicos ni imágenes en el dispositivo.
    </div>
  );
}
