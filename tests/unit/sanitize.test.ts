import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import sharp from "sharp";
import { createHash } from "node:crypto";
import { detectMime, ImageValidationError, sanitizeRetinalImage, stripJpegMetadata, stripPngMetadata } from "@/lib/images/sanitize";

const demo = (f: string) => readFileSync(`public/demo-images/${f}`);

describe("validación y limpieza de imágenes", () => {
  it("acepta un JPEG válido, elimina EXIF y calcula SHA-256", async () => {
    const input = demo("fondo-od-demo.jpg");
    expect((await sharp(input).metadata()).exif).toBeDefined();
    const out = await sanitizeRetinalImage(input, "image/jpeg");
    expect(out.mimeType).toBe("image/jpeg");
    expect(out.metadataRemoved).toContain("APP1 (EXIF/XMP)");
    expect((await sharp(out.bytes).metadata()).exif).toBeUndefined();
    expect(out.sha256).toBe(createHash("sha256").update(out.bytes).digest("hex"));
    expect(out.reencoded).toBe(false);
    expect(out.width).toBe(1024);
  });

  it("acepta la imagen de demostración con lesiones dibujadas", async () => {
    const out = await sanitizeRetinalImage(demo("fondo-od-lesiones-demo.jpg"), "image/jpeg");
    expect(out.quality.acceptable).toBe(true);
  });

  it("acepta PNG", async () => {
    const out = await sanitizeRetinalImage(demo("fondo-oi-demo.png"), "image/png");
    expect(out.extension).toBe("png");
  });

  it("rechaza archivos que no son imágenes aunque tengan extensión .jpg", async () => {
    await expect(sanitizeRetinalImage(demo("invalido-no-es-imagen.jpg"), "image/jpeg")).rejects.toMatchObject({ code: "invalid_type" });
  });

  it("rechaza imágenes en orientación vertical", async () => {
    await expect(sanitizeRetinalImage(demo("invalida-vertical-demo.jpg"), "image/jpeg")).rejects.toMatchObject({ code: "orientation" });
  });

  it("rechaza archivos muy pequeños o de baja resolución", async () => {
    const tiny = demo("invalida-pequena-demo.jpg");
    await expect(sanitizeRetinalImage(tiny, "image/jpeg")).rejects.toBeInstanceOf(ImageValidationError);
    const small = await sharp({ create: { width: 300, height: 300, channels: 3, background: "#a33" } }).jpeg({ quality: 100 }).toBuffer();
    const padded = Buffer.concat([small]);
    await expect(sanitizeRetinalImage(padded.length < 2048 ? Buffer.concat([padded, Buffer.alloc(0)]) : padded, "image/jpeg")).rejects.toBeInstanceOf(ImageValidationError);
  });

  it("rechaza archivos de más de 15 MB", async () => {
    const big = Buffer.alloc(15 * 1024 * 1024 + 1, 0xff);
    await expect(sanitizeRetinalImage(big, "image/jpeg")).rejects.toMatchObject({ code: "too_large" });
  });

  it("rechaza si el tipo declarado no coincide con el contenido", async () => {
    await expect(sanitizeRetinalImage(demo("fondo-od-demo.jpg"), "image/png")).rejects.toMatchObject({ code: "mime_mismatch" });
  });

  it("aplica la orientación EXIF y recodifica sin metadatos", async () => {
    const rotated = await sharp(demo("fondo-od-demo.jpg")).resize(1200, 800).jpeg().withMetadata({ orientation: 3 }).toBuffer();
    const out = await sanitizeRetinalImage(rotated, "image/jpeg");
    expect(out.reencoded).toBe(true);
    expect((await sharp(out.bytes).metadata()).orientation).toBeUndefined();
  });

  it("detecta imágenes oscuras en el control de calidad", async () => {
    const out = await sanitizeRetinalImage(demo("fondo-oscuro-demo.jpg"), "image/jpeg");
    expect(out.quality.mean_brightness).toBeLessThan(25);
    expect(out.quality.acceptable).toBe(false);
  });

  it("detectMime reconoce firmas", () => {
    expect(detectMime(demo("fondo-od-demo.jpg"))).toBe("image/jpeg");
    expect(detectMime(demo("fondo-oi-demo.png"))).toBe("image/png");
    expect(detectMime(Buffer.from("hola"))).toBeNull();
  });

  it("stripPngMetadata elimina fragmentos de texto", async () => {
    const png = await sharp(demo("fondo-oi-demo.png")).png().withMetadata().toBuffer();
    // Inserta un tEXt manual antes de IEND
    const iend = png.indexOf(Buffer.from("IEND")) - 4;
    const data = Buffer.from("Comment\0paciente demo");
    const chunk = Buffer.alloc(12 + data.length);
    chunk.writeUInt32BE(data.length, 0);
    chunk.write("tEXt", 4, "latin1");
    data.copy(chunk, 8);
    const withText = Buffer.concat([png.subarray(0, iend), chunk, png.subarray(iend)]);
    const r = stripPngMetadata(withText);
    expect(r.removed).toContain("tEXt");
    expect(r.bytes.includes(Buffer.from("paciente demo"))).toBe(false);
  });

  it("stripJpegMetadata rechaza estructuras inválidas", () => {
    expect(() => stripJpegMetadata(Buffer.from([0x00, 0x01]))).toThrow(ImageValidationError);
  });
});
