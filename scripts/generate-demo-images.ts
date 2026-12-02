/**
 * Genera imágenes SINTÉTICAS de fondo de ojo para demostraciones y pruebas.
 * No son imágenes médicas reales ni provienen de pacientes.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";

const OUT = path.join(process.cwd(), "public", "demo-images");

/** Generador pseudoaleatorio con semilla: las lesiones salen siempre en el mismo lugar. */
function seeded(seed: number) {
  let s = seed;
  return () => ((s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296);
}

/** Lesiones DIBUJADAS (no reales): puntos rojos tipo hemorragia y manchas amarillas tipo exudado. */
function lesionsSvg(size: number, c: number) {
  const rnd = seeded(42);
  const inside = () => {
    const a = rnd() * Math.PI * 2;
    const r = Math.sqrt(rnd()) * size * 0.36;
    return [c + Math.cos(a) * r, c + Math.sin(a) * r];
  };
  const dots = Array.from({ length: 28 }, () => {
    const [x, y] = inside();
    return `<circle cx="${x}" cy="${y}" r="${size * (0.004 + rnd() * 0.012)}" fill="#5c0a06" opacity="0.9"/>`;
  });
  const exudates = Array.from({ length: 14 }, () => {
    const [x, y] = inside();
    return `<ellipse cx="${x}" cy="${y}" rx="${size * (0.008 + rnd() * 0.014)}" ry="${size * (0.005 + rnd() * 0.008)}" fill="#f3e27a" opacity="0.9"/>`;
  });
  return [...dots, ...exudates].join("");
}

function fundusSvg(opts: { size: number; mirror: boolean; brightness: number; label: string; lesions?: boolean }) {
  const { size, mirror, brightness, label, lesions } = opts;
  const c = size / 2;
  const disc = mirror ? c - size * 0.18 : c + size * 0.18;
  const vessels = Array.from({ length: 8 }, (_, i) => {
    const angle = (i / 8) * Math.PI * 2 + 0.3;
    const x2 = disc + Math.cos(angle) * size * 0.42;
    const y2 = c + Math.sin(angle) * size * 0.38;
    const cx = disc + Math.cos(angle + 0.4) * size * 0.2;
    const cy = c + Math.sin(angle + 0.4) * size * 0.2;
    return `<path d="M ${disc} ${c} Q ${cx} ${cy} ${x2} ${y2}" stroke="#7a1d0c" stroke-width="${size * 0.008}" fill="none" opacity="0.85"/>`;
  }).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">
  <defs>
    <radialGradient id="g" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#e0733a"/>
      <stop offset="70%" stop-color="#b8461c"/>
      <stop offset="100%" stop-color="#5a1a08"/>
    </radialGradient>
  </defs>
  <rect width="100%" height="100%" fill="#000"/>
  <g opacity="${brightness}">
    <circle cx="${c}" cy="${c}" r="${size * 0.46}" fill="url(#g)"/>
    ${vessels}
    <circle cx="${disc}" cy="${c}" r="${size * 0.06}" fill="#f6d28b"/>
    <circle cx="${mirror ? c + size * 0.1 : c - size * 0.1}" cy="${c}" r="${size * 0.035}" fill="#7a2a10"/>
    ${lesions ? lesionsSvg(size, c) : ""}
  </g>
  <text x="${size * 0.04}" y="${size * 0.96}" font-family="sans-serif" font-size="${size * 0.035}" fill="#ffffff">${label}</text>
</svg>`;
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  const exif = { IFD0: { Make: "DEMO", Model: "Camara Demo", Copyright: "Imagen sintetica de demostracion" } };

  const right = await sharp(Buffer.from(fundusSvg({ size: 1024, mirror: false, brightness: 1, label: "SINTETICA DEMO - OD" })))
    .jpeg({ quality: 90 })
    .withExif(exif)
    .toBuffer();
  const left = await sharp(Buffer.from(fundusSvg({ size: 1024, mirror: true, brightness: 1, label: "SINTETICA DEMO - OI" })))
    .jpeg({ quality: 90 })
    .withExif(exif)
    .toBuffer();
  const rightLesions = await sharp(
    Buffer.from(fundusSvg({ size: 1024, mirror: false, brightness: 1, label: "SINTETICA DEMO - OD CON LESIONES DIBUJADAS", lesions: true })),
  )
    .jpeg({ quality: 90 })
    .toBuffer();
  const dark = await sharp(Buffer.from(fundusSvg({ size: 1024, mirror: false, brightness: 0.12, label: "DEMO OSCURA" })))
    .jpeg({ quality: 90 })
    .toBuffer();
  const leftPng = await sharp(Buffer.from(fundusSvg({ size: 900, mirror: true, brightness: 1, label: "SINTETICA DEMO - OI PNG" })))
    .png()
    .toBuffer();
  const vertical = await sharp({ create: { width: 600, height: 1000, channels: 3, background: "#b8461c" } })
    .jpeg()
    .toBuffer();
  const tiny = await sharp({ create: { width: 200, height: 200, channels: 3, background: "#b8461c" } })
    .jpeg({ quality: 100 })
    .toBuffer();

  writeFileSync(path.join(OUT, "fondo-od-demo.jpg"), right);
  writeFileSync(path.join(OUT, "fondo-oi-demo.jpg"), left);
  writeFileSync(path.join(OUT, "fondo-od-lesiones-demo.jpg"), rightLesions);
  writeFileSync(path.join(OUT, "fondo-oi-demo.png"), leftPng);
  writeFileSync(path.join(OUT, "fondo-oscuro-demo.jpg"), dark);
  writeFileSync(path.join(OUT, "invalida-vertical-demo.jpg"), vertical);
  writeFileSync(path.join(OUT, "invalida-pequena-demo.jpg"), tiny);
  writeFileSync(path.join(OUT, "invalido-no-es-imagen.jpg"), "Esto no es una imagen. Archivo de prueba.\n".repeat(200));
  console.log("Imágenes sintéticas generadas en", OUT);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
