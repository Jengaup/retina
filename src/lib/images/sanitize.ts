import { createHash } from "node:crypto";
import sharp from "sharp";

export const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
export const MIN_IMAGE_BYTES = 2 * 1024;
export const MIN_DIMENSION = 512;
export const ALLOWED_MIME = ["image/jpeg", "image/png"] as const;
export type AllowedMime = (typeof ALLOWED_MIME)[number];

export class ImageValidationError extends Error {
  constructor(
    message: string,
    readonly code: string,
  ) {
    super(message);
    this.name = "ImageValidationError";
  }
}

export interface SanitizedImage {
  bytes: Buffer;
  mimeType: AllowedMime;
  extension: "jpg" | "png";
  width: number;
  height: number;
  sha256: string;
  metadataRemoved: string[];
  reencoded: boolean;
  quality: QualityReport;
}

export interface QualityReport {
  mean_brightness: number;
  sharpness: number;
  warnings: string[];
  acceptable: boolean;
}

export function detectMime(bytes: Uint8Array): AllowedMime | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length >= 8 && png.every((b, i) => bytes[i] === b)) return "image/png";
  return null;
}

/** Elimina segmentos APP1 (EXIF/XMP), APP12, APP13 (IPTC) y comentarios sin recomprimir. */
export function stripJpegMetadata(input: Buffer): { bytes: Buffer; removed: string[] } {
  const removed: string[] = [];
  if (input[0] !== 0xff || input[1] !== 0xd8) throw new ImageValidationError("JPEG inválido", "invalid_jpeg");
  const parts: Buffer[] = [input.subarray(0, 2)];
  let i = 2;
  while (i < input.length) {
    if (input[i] !== 0xff) throw new ImageValidationError("Estructura JPEG inválida", "invalid_jpeg");
    const marker = input[i + 1]!;
    if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      parts.push(input.subarray(i, i + 2));
      i += 2;
      continue;
    }
    if (marker === 0xda) {
      // Inicio de datos de imagen: se copia el resto sin cambios.
      parts.push(input.subarray(i));
      break;
    }
    if (i + 4 > input.length) throw new ImageValidationError("JPEG truncado", "invalid_jpeg");
    const len = input.readUInt16BE(i + 2);
    const end = i + 2 + len;
    if (len < 2 || end > input.length) throw new ImageValidationError("JPEG truncado", "invalid_jpeg");
    const drop =
      marker === 0xe1 ? "APP1 (EXIF/XMP)" : marker === 0xec ? "APP12" : marker === 0xed ? "APP13 (IPTC)" : marker === 0xfe ? "COM" : null;
    if (drop) removed.push(drop);
    else parts.push(input.subarray(i, end));
    i = end;
  }
  return { bytes: Buffer.concat(parts), removed };
}

const PNG_DROP_CHUNKS = new Set(["tEXt", "zTXt", "iTXt", "eXIf", "tIME"]);

/** Elimina fragmentos de texto, EXIF y fecha de un PNG sin recomprimir. */
export function stripPngMetadata(input: Buffer): { bytes: Buffer; removed: string[] } {
  const removed: string[] = [];
  const parts: Buffer[] = [input.subarray(0, 8)];
  let i = 8;
  while (i + 12 <= input.length) {
    const len = input.readUInt32BE(i);
    const type = input.toString("latin1", i + 4, i + 8);
    const end = i + 12 + len;
    if (end > input.length) throw new ImageValidationError("PNG truncado", "invalid_png");
    if (PNG_DROP_CHUNKS.has(type)) removed.push(type);
    else parts.push(input.subarray(i, end));
    i = end;
    if (type === "IEND") break;
  }
  return { bytes: Buffer.concat(parts), removed };
}

export async function assessQuality(bytes: Buffer): Promise<QualityReport> {
  const stats = await sharp(bytes).stats();
  const colorChannels = stats.channels.slice(0, 3);
  const mean = colorChannels.reduce((a, c) => a + c.mean, 0) / Math.max(1, colorChannels.length);
  const warnings: string[] = [];
  if (mean < 25) warnings.push("La imagen está muy oscura.");
  if (mean > 235) warnings.push("La imagen está sobreexpuesta.");
  if (stats.sharpness < 0.5) warnings.push("La imagen podría estar desenfocada.");
  return {
    mean_brightness: Math.round(mean * 10) / 10,
    sharpness: Math.round(stats.sharpness * 100) / 100,
    warnings,
    acceptable: warnings.length === 0,
  };
}

/**
 * Valida y limpia una imagen de retina:
 *  - tamaño, firma de bytes (no se confía en la extensión ni el tipo declarado);
 *  - dimensiones mínimas y orientación (aplica la orientación EXIF si existe);
 *  - elimina metadatos innecesarios;
 *  - calcula SHA-256 del archivo final y métricas básicas de calidad.
 */
export async function sanitizeRetinalImage(input: Buffer, declaredMime?: string | null): Promise<SanitizedImage> {
  if (input.length > MAX_IMAGE_BYTES) {
    throw new ImageValidationError("El archivo supera 15 MB. Reduzca el tamaño o use otra imagen.", "too_large");
  }
  if (input.length < MIN_IMAGE_BYTES) {
    throw new ImageValidationError("El archivo es demasiado pequeño para ser una imagen de retina.", "too_small");
  }
  const mime = detectMime(input);
  if (!mime) {
    throw new ImageValidationError("Formato no permitido. Use una imagen JPG o PNG.", "invalid_type");
  }
  if (declaredMime && declaredMime !== mime && !(declaredMime === "image/jpg" && mime === "image/jpeg")) {
    throw new ImageValidationError("El tipo de archivo no coincide con su contenido.", "mime_mismatch");
  }

  let meta: Awaited<ReturnType<ReturnType<typeof sharp>["metadata"]>>;
  try {
    meta = await sharp(input).metadata();
  } catch {
    throw new ImageValidationError("No se pudo leer la imagen. El archivo puede estar dañado.", "unreadable");
  }
  if (!meta.width || !meta.height) {
    throw new ImageValidationError("No se pudo leer el tamaño de la imagen.", "unreadable");
  }

  let bytes: Buffer;
  let removed: string[];
  let reencoded = false;
  let width = meta.width;
  let height = meta.height;

  if (meta.orientation && meta.orientation !== 1) {
    // La orientación EXIF requiere rotar los píxeles; se recodifica sin metadatos.
    const out = mime === "image/png"
      ? await sharp(input).rotate().png().toBuffer({ resolveWithObject: true })
      : await sharp(input).rotate().jpeg({ quality: 98, chromaSubsampling: "4:4:4" }).toBuffer({ resolveWithObject: true });
    bytes = out.data;
    width = out.info.width;
    height = out.info.height;
    removed = ["EXIF (orientación aplicada)"];
    reencoded = true;
  } else {
    const r = mime === "image/jpeg" ? stripJpegMetadata(input) : stripPngMetadata(input);
    bytes = r.bytes;
    removed = r.removed;
  }

  if (width < MIN_DIMENSION || height < MIN_DIMENSION) {
    throw new ImageValidationError(`Resolución insuficiente (${width}×${height}). Mínimo ${MIN_DIMENSION}×${MIN_DIMENSION} píxeles.`, "low_resolution");
  }
  const ratio = width / height;
  if (ratio < 0.75) {
    throw new ImageValidationError("La imagen está en orientación vertical. Use la imagen horizontal que produce la cámara.", "orientation");
  }
  if (ratio > 2.2) {
    throw new ImageValidationError("La proporción de la imagen no corresponde a una foto de fondo de ojo.", "aspect_ratio");
  }

  const quality = await assessQuality(bytes);
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  return {
    bytes,
    mimeType: mime,
    extension: mime === "image/png" ? "png" : "jpg",
    width,
    height,
    sha256,
    metadataRemoved: removed,
    reencoded,
    quality,
  };
}
