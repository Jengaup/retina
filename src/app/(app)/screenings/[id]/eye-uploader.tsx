"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, CheckCircle2, Loader2, RotateCcw, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { useOnline } from "@/components/connectivity";
import { EYE_LABELS } from "@/lib/domain/labels";

const MAX = 15 * 1024 * 1024;

export interface CurrentImage {
  id: string;
  width: number;
  height: number;
  sha256: string;
  warnings: string[];
}

function uploadWithProgress(url: string, body: FormData, onProgress: (pct: number) => void): Promise<{ status: number; json: { error?: string } }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);
    xhr.timeout = 120_000;
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => {
      let json = {};
      try {
        json = JSON.parse(xhr.responseText);
      } catch {}
      resolve({ status: xhr.status, json });
    };
    xhr.onerror = () => reject(new Error("network"));
    xhr.ontimeout = () => reject(new Error("timeout"));
    xhr.send(body);
  });
}

export function EyeUploader({ screeningId, eye, current, canUpload }: { screeningId: string; eye: "right" | "left"; current: CurrentImage | null; canUpload: boolean }) {
  const router = useRouter();
  const online = useOnline();
  const inputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retryable, setRetryable] = useState(false);

  // Las previsualizaciones son temporales: se liberan de memoria al terminar o al salir.
  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  const clearLocal = () => {
    if (preview) URL.revokeObjectURL(preview);
    setPreview(null);
    setFile(null);
    if (inputRef.current) inputRef.current.value = "";
  };

  const upload = async (f: File) => {
    setError(null);
    setRetryable(false);
    const fd = new FormData();
    fd.append("eye", eye);
    fd.append("file", f);
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        setProgress(0);
        const res = await uploadWithProgress(`/api/screenings/${screeningId}/images`, fd, setProgress);
        setProgress(null);
        if (res.status >= 200 && res.status < 300) {
          clearLocal();
          router.refresh();
          return;
        }
        setError(res.json.error ?? "No se pudo cargar la imagen.");
        setRetryable(res.status >= 500);
        return;
      } catch {
        setProgress(null);
        if (attempt < 3) await new Promise((r) => setTimeout(r, attempt * 1500));
      }
    }
    setError("Se perdió la conexión durante la carga. Verifique la señal y pulse Reintentar.");
    setRetryable(true);
  };

  const onPick = (f: File | undefined) => {
    if (!f) return;
    setError(null);
    if (!["image/jpeg", "image/png", "image/jpg"].includes(f.type)) {
      setError("Formato no permitido. Use una imagen JPG o PNG.");
      return;
    }
    if (f.size > MAX) {
      setError("El archivo supera 15 MB.");
      return;
    }
    if (preview) URL.revokeObjectURL(preview);
    setPreview(URL.createObjectURL(f));
    setFile(f);
  };

  const label = EYE_LABELS[eye];
  return (
    <section aria-labelledby={`eye-${eye}`} className="flex flex-col gap-3 rounded-lg border-2 border-border bg-card p-4" data-testid={`eye-${eye}`}>
      <div className="flex items-center justify-between gap-2">
        <h3 id={`eye-${eye}`} className="text-lg font-semibold">{label}</h3>
        {current ? (
          <Badge tone="success"><CheckCircle2 aria-hidden="true" /> Cargada</Badge>
        ) : (
          <Badge tone="warning">Falta imagen</Badge>
        )}
      </div>

      <div className="aspect-square w-full overflow-hidden rounded-lg bg-black">
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={preview} alt={`Previsualización local, ${label}`} className="h-full w-full object-contain" />
        ) : current ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={`/api/images/${current.id}`} alt={`Imagen de fondo de ojo, ${label}`} className="h-full w-full object-contain" />
        ) : (
          <div className="flex h-full items-center justify-center text-white/80">
            <Camera className="size-12" aria-hidden="true" />
          </div>
        )}
      </div>

      {current && !preview ? (
        <p className="text-sm text-muted-foreground">
          {current.width}×{current.height} px · SHA-256 {current.sha256.slice(0, 12)}…
        </p>
      ) : null}
      {current?.warnings.length && !preview ? (
        <Alert tone="warning">Calidad: {current.warnings.join(" ")} Considere repetir la imagen.</Alert>
      ) : null}

      {progress !== null ? (
        <div role="progressbar" aria-label={`Cargando ${label}`} aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} className="h-3 w-full overflow-hidden rounded-full bg-muted">
          <div className="h-full bg-primary transition-all" style={{ width: `${progress}%` }} />
        </div>
      ) : null}
      {error ? <Alert tone="danger" data-testid={`upload-error-${eye}`}>{error}</Alert> : null}

      {canUpload ? (
        <div className="flex flex-wrap gap-2">
          <input
            ref={inputRef}
            id={`file-${eye}`}
            type="file"
            accept="image/jpeg,image/png"
            className="sr-only"
            onChange={(e) => onPick(e.target.files?.[0])}
            data-testid={`file-${eye}`}
          />
          {!preview ? (
            <Button type="button" variant={current ? "outline" : "default"} onClick={() => inputRef.current?.click()} disabled={!online || progress !== null}>
              {current ? <RotateCcw aria-hidden="true" /> : <Upload aria-hidden="true" />}
              {current ? "Reemplazar imagen" : "Seleccionar imagen"}
            </Button>
          ) : (
            <>
              <Button type="button" onClick={() => file && upload(file)} disabled={!online || progress !== null} data-testid={`confirm-upload-${eye}`}>
                {progress !== null ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Upload aria-hidden="true" />}
                {progress !== null ? `Cargando ${progress}%` : "Usar esta imagen"}
              </Button>
              <Button type="button" variant="outline" onClick={clearLocal} disabled={progress !== null}>
                Elegir otra
              </Button>
            </>
          )}
          {retryable && file ? (
            <Button type="button" variant="secondary" onClick={() => upload(file)} disabled={!online}>
              <RotateCcw aria-hidden="true" /> Reintentar
            </Button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
