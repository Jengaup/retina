import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";

export interface SummaryData {
  organizationName: string;
  isDemo: boolean;
  patient: { name: string; dateOfBirth: string; mrn: string | null };
  screening: { id: string; date: string; location: string; camera: string | null };
  ai: {
    resultTitle: string;
    resultDescription: string;
    rightEye: string;
    leftEye: string;
    provider: string;
    modelVersion: string;
    analyzedAt: string;
    limitations: string;
    recommendation: string;
    isSimulated: boolean;
  } | null;
  review: { decision: string; reviewer: string; reviewedAt: string; observations: string | null } | null;
  referral: { status: string; provider: string | null; priority: string } | null;
  generatedAt: string;
  generatedBy: string;
}

// Las fuentes estándar de PDF usan WinAnsi: se normalizan caracteres fuera de ese juego.
function safe(text: string): string {
  return text.replace(/[→←]/g, "->").replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[^\x00-\xFF]/g, "?");
}

function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const words = safe(text).split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const candidate = line ? line + " " + w : w;
    if (font.widthOfTextAtSize(candidate, size) > width && line) {
      lines.push(line);
      line = w;
    } else line = candidate;
  }
  if (line) lines.push(line);
  return lines;
}

export async function buildScreeningSummaryPdf(d: SummaryData): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle("Resumen de cernimiento (demostración)");
  pdf.setProducer("RetinaRural PR MVP");
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  let page: PDFPage = pdf.addPage([612, 792]);
  const margin = 50;
  const width = 612 - margin * 2;
  let y = 742;

  const ensure = (h: number) => {
    if (y - h < 60) {
      page = pdf.addPage([612, 792]);
      y = 742;
    }
  };
  const text = (t: string, opts: { size?: number; bold?: boolean; color?: [number, number, number] } = {}) => {
    const size = opts.size ?? 10;
    const f = opts.bold ? bold : font;
    for (const l of wrap(t, f, size, width)) {
      ensure(size + 4);
      page.drawText(l, { x: margin, y, size, font: f, color: rgb(...(opts.color ?? [0.1, 0.1, 0.1])) });
      y -= size + 4;
    }
  };
  const gap = (h = 8) => (y -= h);
  const heading = (t: string) => {
    gap(6);
    text(t, { size: 12, bold: true, color: [0.05, 0.25, 0.45] });
    gap(2);
  };

  // Aviso destacado
  page.drawRectangle({ x: margin - 6, y: y - 46, width: width + 12, height: 58, color: rgb(1, 0.96, 0.85), borderColor: rgb(0.8, 0.6, 0.1), borderWidth: 1 });
  text("DOCUMENTO DE DEMOSTRACIÓN · MVP · NO ES UN DIAGNÓSTICO MÉDICO", { size: 11, bold: true, color: [0.5, 0.3, 0] });
  text("Resumen de cernimiento asistido por IA. No debe usarse con pacientes reales hasta completar validación clínica, regulatoria, contractual y de seguridad.", { size: 9 });
  gap(14);

  text("RetinaRural PR · Resumen de cernimiento de retinopatía diabética", { size: 14, bold: true });
  text(`${d.organizationName}${d.isDemo ? " · Organización de demostración" : ""}`, { size: 10 });
  gap();

  heading("Paciente");
  text(`Nombre: ${d.patient.name}`);
  text(`Fecha de nacimiento: ${d.patient.dateOfBirth}`);
  text(`Expediente: ${d.patient.mrn ?? "No registrado"}`);

  heading("Estudio");
  text(`Identificador: ${d.screening.id}`);
  text(`Fecha: ${d.screening.date}`);
  text(`Lugar: ${d.screening.location}`);
  text(`Cámara: ${d.screening.camera ?? "No registrada"}`);

  heading("Resultado del cernimiento asistido por IA");
  if (d.ai) {
    if (d.ai.isSimulated) text("RESULTADO SIMULADO: no proviene de un dispositivo autorizado.", { bold: true, color: [0.6, 0.2, 0] });
    text(d.ai.resultTitle, { bold: true, size: 11 });
    text(d.ai.resultDescription);
    text(`Ojo derecho: ${d.ai.rightEye}`);
    text(`Ojo izquierdo: ${d.ai.leftEye}`);
    text(`Recomendación operativa: ${d.ai.recommendation}`);
    text(`Proveedor: ${d.ai.provider} · Versión del modelo: ${d.ai.modelVersion} · Análisis: ${d.ai.analyzedAt}`, { size: 9 });
    text(`Limitaciones: ${d.ai.limitations}`, { size: 9 });
  } else {
    text("Sin resultado disponible.");
  }

  heading("Revisión clínica (registrada por separado)");
  if (d.review) {
    text(`Decisión: ${d.review.decision}`);
    text(`Revisor: ${d.review.reviewer} · ${d.review.reviewedAt}`);
    if (d.review.observations) text(`Observaciones: ${d.review.observations}`);
  } else {
    text("Pendiente de revisión clínica.");
  }

  if (d.referral) {
    heading("Referido");
    text(`Estado: ${d.referral.status} · Prioridad: ${d.referral.priority}`);
    text(`Proveedor: ${d.referral.provider ?? "Por asignar"}`);
  }

  gap(12);
  text("Este resumen es informativo para la coordinación del cuidado. La interpretación y las decisiones clínicas corresponden a profesionales de la salud. No incluye recomendaciones de medicamentos ni tratamientos.", { size: 8, color: [0.35, 0.35, 0.35] });
  text(`Generado: ${d.generatedAt} por ${d.generatedBy}`, { size: 8, color: [0.35, 0.35, 0.35] });

  return pdf.save();
}
