/**
 * Plantillas de notificación. Las externas (SMS, WhatsApp, correo) NUNCA incluyen
 * resultados, diagnósticos, imágenes ni detalles clínicos: solo recordatorios logísticos.
 */
export type TemplateKey =
  | "appointment.reminder"
  | "followup.reminder"
  | "followup.positive_screening"
  | "followup.repeat_imaging"
  | "followup.missed_appointment"
  | "referral.required"
  | "review.pending";

type Lang = "es" | "en";

export interface RenderedTemplate {
  title: string;
  body: string;
}

export const EXTERNAL_TEMPLATES: readonly TemplateKey[] = ["appointment.reminder", "followup.reminder"];

const EXTERNAL: Record<"appointment.reminder" | "followup.reminder", Record<Lang, (v: Record<string, string>) => RenderedTemplate>> = {
  "appointment.reminder": {
    es: (v) => ({
      title: "Recordatorio de cita",
      body: `Hola, le recordamos su cita el ${v.date ?? "[fecha]"} en ${v.place ?? "[lugar]"}. Si necesita cambiarla, llame al ${v.phone ?? "[teléfono]"}. ${v.org ?? ""}`.trim(),
    }),
    en: (v) => ({
      title: "Appointment reminder",
      body: `Hello, this is a reminder of your appointment on ${v.date ?? "[date]"} at ${v.place ?? "[place]"}. To reschedule, call ${v.phone ?? "[phone]"}. ${v.org ?? ""}`.trim(),
    }),
  },
  "followup.reminder": {
    es: (v) => ({
      title: "Le estamos buscando",
      body: `Hola, ${v.org ?? "su clínica"} quiere comunicarse con usted. Por favor llame al ${v.phone ?? "[teléfono]"}.`,
    }),
    en: (v) => ({
      title: "Please contact us",
      body: `Hello, ${v.org ?? "your clinic"} would like to reach you. Please call ${v.phone ?? "[phone]"}.`,
    }),
  },
};

const INTERNAL: Record<Exclude<TemplateKey, "appointment.reminder" | "followup.reminder">, RenderedTemplate> = {
  "followup.positive_screening": {
    title: "Estudio requiere seguimiento",
    body: "Un cernimiento sugiere evaluación especializada. Revise el caso y coordine el referido después de la revisión clínica.",
  },
  "followup.repeat_imaging": {
    title: "Repetir imágenes",
    body: "Un estudio tuvo imágenes no evaluables. Coordine la repetición de imágenes con el paciente.",
  },
  "followup.missed_appointment": {
    title: "Cita no completada",
    body: "Un paciente no completó su cita con el especialista. Registre un nuevo intento de contacto.",
  },
  "referral.required": {
    title: "Referido confirmado",
    body: "Un revisor clínico confirmó que el paciente necesita referido. Coordine la cita.",
  },
  "review.pending": {
    title: "Revisión clínica pendiente",
    body: "Hay un estudio con resultado disponible esperando revisión clínica.",
  },
};

export function renderTemplate(key: TemplateKey, lang: Lang = "es", vars: Record<string, string> = {}): RenderedTemplate {
  if (key === "appointment.reminder" || key === "followup.reminder") return EXTERNAL[key][lang](vars);
  return INTERNAL[key];
}

/** Términos que nunca deben aparecer en mensajes externos. */
export const FORBIDDEN_EXTERNAL_TERMS = [
  "retinopat", "diabet", "resultado", "result", "diagn", "positivo", "positive", "referible", "referable",
  "no evaluable", "ungradable", "imagen", "image", "ojo", "eye", "retina",
];

export function assertSafeExternalMessage(text: string): void {
  const lower = text.toLowerCase();
  const hit = FORBIDDEN_EXTERNAL_TERMS.find((t) => lower.includes(t));
  if (hit) throw new Error(`Mensaje externo bloqueado: contiene información clínica ("${hit}")`);
}
