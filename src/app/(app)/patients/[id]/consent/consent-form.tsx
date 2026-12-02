"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { Alert } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useOnline } from "@/components/connectivity";
import { recordConsent } from "../../actions";
import { CONSENT_TEXT } from "./consent-text";

export function ConsentForm({
  patientId,
  screeningId,
  defaultLanguage,
  defaultName,
}: {
  patientId: string;
  screeningId?: string;
  defaultLanguage: "es" | "en";
  defaultName: string;
}) {
  const router = useRouter();
  const online = useOnline();
  const [lang, setLang] = useState<"es" | "en">(defaultLanguage);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const [hasDrawn, setHasDrawn] = useState(false);
  const text = CONSENT_TEXT[lang];

  const pos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * e.currentTarget.width, y: ((e.clientY - r.top) / r.height) * e.currentTarget.height };
  };

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        const fd = new FormData(e.currentTarget);
        setBusy(true);
        setError(null);
        const res = await recordConsent({
          patient_id: patientId,
          screening_id: screeningId,
          language: lang,
          signed_name: String(fd.get("signed_name") ?? ""),
          understood: fd.get("understood") === "on",
          accepts_reminders: fd.get("accepts_reminders") === "on",
          signature_data: hasDrawn ? canvasRef.current?.toDataURL("image/png") : undefined,
        });
        setBusy(false);
        if (!res.ok) return setError(res.error);
        router.push(screeningId ? `/screenings/${screeningId}` : `/patients/${patientId}`);
        router.refresh();
      }}
    >
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle as="h2" lang={lang}>{text.title}</CardTitle>
            <div role="group" aria-label="Idioma del documento" className="flex gap-1">
              {(["es", "en"] as const).map((l) => (
                <Button key={l} type="button" size="sm" variant={lang === l ? "default" : "outline"} aria-pressed={lang === l} onClick={() => setLang(l)}>
                  {l === "es" ? "Español" : "English"}
                </Button>
              ))}
            </div>
          </div>
        </CardHeader>
        <CardContent lang={lang} className="flex flex-col gap-2">
          {text.paragraphs.map((p) => (
            <p key={p}>{p}</p>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="flex flex-col gap-4 pt-4 sm:pt-5">
          <Field id="signed_name" label="Nombre de quien firma (paciente o persona autorizada)" required>
            {(p) => <Input {...p} name="signed_name" defaultValue={defaultName} autoComplete="off" />}
          </Field>
          <div>
            <p className="text-sm font-semibold" id="sig-label">Firma (opcional en esta demostración)</p>
            <canvas
              ref={canvasRef}
              width={600}
              height={160}
              aria-labelledby="sig-label"
              role="img"
              className="mt-1 h-32 w-full touch-none rounded-lg border-2 border-input bg-card"
              onPointerDown={(e) => {
                drawing.current = true;
                const ctx = e.currentTarget.getContext("2d")!;
                const { x, y } = pos(e);
                ctx.lineWidth = 2.5;
                ctx.lineCap = "round";
                ctx.beginPath();
                ctx.moveTo(x, y);
              }}
              onPointerMove={(e) => {
                if (!drawing.current) return;
                const ctx = e.currentTarget.getContext("2d")!;
                const { x, y } = pos(e);
                ctx.lineTo(x, y);
                ctx.stroke();
                setHasDrawn(true);
              }}
              onPointerUp={() => (drawing.current = false)}
              onPointerLeave={() => (drawing.current = false)}
            />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                const c = canvasRef.current!;
                c.getContext("2d")!.clearRect(0, 0, c.width, c.height);
                setHasDrawn(false);
              }}
            >
              Borrar firma
            </Button>
          </div>
          <label className="flex min-h-11 items-start gap-3">
            <input type="checkbox" name="accepts_reminders" className="mt-1 size-6 shrink-0" />
            <span lang={lang}>{text.reminders}</span>
          </label>
          <label className="flex min-h-11 items-start gap-3 font-semibold">
            <input type="checkbox" name="understood" required className="mt-1 size-6 shrink-0" />
            <span lang={lang}>{text.confirm}</span>
          </label>
          <p className="text-sm text-muted-foreground">Se registrará la fecha, la versión del documento y su usuario como la persona que obtuvo el consentimiento.</p>
        </CardContent>
      </Card>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" size="lg" disabled={busy || !online}>
          {busy ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
          Registrar consentimiento
        </Button>
        <Button type="button" variant="outline" size="lg" onClick={() => router.back()}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}
