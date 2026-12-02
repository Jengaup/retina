"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import { NativeSelect } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useOnline } from "@/components/connectivity";

const SCENARIOS = [
  ["auto", "Automático: según el número del estudio, no según la imagen"],
  ["no_referable", "No referible"],
  ["referable", "Referible"],
  ["vision_threatening", "Amenaza la visión (sospecha)"],
  ["ungradable", "No evaluable"],
  ["provider_error", "Error del proveedor"],
] as const;

/**
 * Envío idempotente: la misma clave se reutiliza en reintentos por fallas de red,
 * de modo que el servidor nunca crea dos análisis para un mismo envío.
 * La clave (un UUID sin datos personales) se guarda en sessionStorage solo durante el envío.
 */
export function AnalysisLauncher({ screeningId, isMock, retry }: { screeningId: string; isMock: boolean; retry: boolean }) {
  const router = useRouter();
  const online = useOnline();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [scenario, setScenario] = useState<string>("auto");
  const storageKey = `rr-idem-${screeningId}`;

  const submit = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    let key: string | null = null;
    try {
      key = sessionStorage.getItem(storageKey);
    } catch {}
    if (!key || retry) {
      key = crypto.randomUUID();
      try {
        sessionStorage.setItem(storageKey, key);
      } catch {}
    }
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const res = await fetch(`/api/screenings/${screeningId}/analyze`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ idempotencyKey: key, scenario: isMock ? scenario : undefined }),
        });
        const json = await res.json().catch(() => ({}));
        try {
          sessionStorage.removeItem(storageKey);
        } catch {}
        if (!res.ok && json.error) setError(json.error);
        setBusy(false);
        router.refresh();
        return;
      } catch {
        await new Promise((r) => setTimeout(r, attempt * 2000));
      }
    }
    setBusy(false);
    setError("No se pudo contactar el servidor. Verifique la conexión y vuelva a intentar; no se duplicará el envío.");
  };

  return (
    <div className="flex flex-col gap-3">
      {isMock ? (
        <div className="flex max-w-md flex-col gap-1.5">
          <Label htmlFor="scenario">Escenario simulado (solo demostración)</Label>
          <NativeSelect id="scenario" value={scenario} onChange={(e) => setScenario(e.target.value)}>
            {SCENARIOS.map(([v, l]) => (
              <option key={v} value={v}>{l}</option>
            ))}
          </NativeSelect>
        </div>
      ) : null}
      <div>
        <Button size="lg" onClick={submit} disabled={busy || !online} data-testid="submit-analysis">
          {busy ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Send aria-hidden="true" />}
          {busy ? "Enviando y analizando…" : retry ? "Reintentar análisis" : "Enviar a análisis"}
        </Button>
      </div>
      <div aria-live="polite">{error ? <Alert tone="danger">{error}</Alert> : null}</div>
    </div>
  );
}

/** Mientras el análisis está en curso, refresca el estado periódicamente. */
export function AnalysisPoller() {
  const router = useRouter();
  const ticks = useRef(0);
  useEffect(() => {
    const id = setInterval(() => {
      ticks.current++;
      router.refresh();
    }, 2500);
    return () => clearInterval(id);
  }, [router]);
  return (
    <p role="status" className="flex items-center gap-2 font-semibold text-info">
      <Loader2 className="size-5 animate-spin" aria-hidden="true" /> Analizando imágenes… Puede tardar unos segundos.
    </p>
  );
}
