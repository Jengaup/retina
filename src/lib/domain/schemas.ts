import { z } from "zod";

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Máximo ${max} caracteres`)
    .optional()
    .transform((v) => (v ? v : undefined));

const phoneRegex = /^[0-9+()\-\s.]{7,20}$/;

export const contactMethods = ["phone", "sms", "whatsapp", "email", "mail"] as const;
export const languages = ["es", "en"] as const;
export const sexes = ["female", "male", "unknown"] as const;

export const patientSchema = z.object({
  first_name: z.string().trim().min(1, "Escriba el nombre").max(80),
  last_name: z.string().trim().min(1, "Escriba los apellidos").max(120),
  date_of_birth: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Use el formato AAAA-MM-DD")
    .refine((v) => {
      const d = new Date(v + "T00:00:00");
      return !Number.isNaN(d.getTime()) && d <= new Date() && d.getFullYear() > 1900;
    }, "Fecha de nacimiento no válida"),
  medical_record_number: optionalText(40),
  sex: z.enum(sexes).optional(),
  phone: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v ? v : undefined))
    .refine((v) => !v || phoneRegex.test(v), "Teléfono no válido"),
  preferred_contact_method: z.enum(contactMethods),
  municipality: z.string().trim().min(2, "Seleccione el municipio").max(80),
  preferred_language: z.enum(languages),
  primary_location_id: z
    .string()
    .optional()
    .transform((v) => (v ? v : undefined))
    .pipe(z.uuid().optional()),
  diabetes_confirmed: z.boolean(),
  last_retinal_exam_date: z
    .string()
    .optional()
    .transform((v) => (v ? v : undefined))
    .refine((v) => !v || /^\d{4}-\d{2}-\d{2}$/.test(v), "Use el formato AAAA-MM-DD")
    .refine((v) => !v || new Date(v + "T00:00:00") <= new Date(), "La fecha no puede ser futura"),
  needs_transport: z.boolean(),
  contact_full_name: optionalText(200),
  contact_relationship: optionalText(60),
  contact_phone: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v ? v : undefined))
    .refine((v) => !v || phoneRegex.test(v), "Teléfono no válido"),
});
export type PatientInput = z.input<typeof patientSchema>;
export type PatientValues = z.output<typeof patientSchema>;

export const CONSENT_DOCUMENT_VERSION = "es-2026.1";

export const consentSchema = z.object({
  patient_id: z.uuid(),
  screening_id: z.uuid().optional(),
  language: z.enum(languages),
  signed_name: z.string().trim().min(2, "Escriba el nombre de quien firma").max(200),
  understood: z.literal(true, { error: "Debe confirmar que la persona entendió y acepta" }),
  accepts_reminders: z.boolean(),
  signature_data: z.string().max(200000).optional(),
});
export type ConsentInput = z.input<typeof consentSchema>;

export const eventSchema = z.object({
  name: z.string().trim().min(2, "Escriba un nombre").max(200),
  location_id: z.uuid("Seleccione la ubicación"),
  event_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Seleccione la fecha"),
  notes: optionalText(2000),
});

export const reviewSchema = z.object({
  screening_id: z.uuid(),
  decision: z.enum(["no_referral_needed", "refer_routine", "refer_urgent", "repeat_imaging"]),
  observations: optionalText(4000),
});

export const referralSchema = z.object({
  screening_id: z.uuid(),
  provider_id: z.uuid("Seleccione un proveedor"),
  priority: z.enum(["routine", "priority", "urgent"]),
  reason: z.string().trim().min(3, "Indique el motivo").max(2000),
});

export const followUpSchema = z.object({
  referral_id: z.uuid(),
  method: z.enum(contactMethods),
  outcome: z.enum(["reached", "no_answer", "voicemail", "wrong_number", "declined", "scheduled"]),
  notes: optionalText(2000),
});

export const appointmentSchema = z.object({
  referral_id: z.uuid(),
  provider_id: z.uuid("Seleccione un proveedor"),
  scheduled_for: z.string().min(10, "Indique fecha y hora"),
  transport_arranged: z.boolean(),
  notes: optionalText(2000),
});

export const closeReferralSchema = z.object({
  referral_id: z.uuid(),
  status: z.enum(["declined", "unable_to_contact", "cancelled"]),
  justification: z.string().trim().min(10, "La justificación debe tener al menos 10 caracteres").max(2000),
});

export const inviteSchema = z.object({
  email: z.email("Correo no válido"),
  full_name: z.string().trim().min(2).max(200),
  role: z.enum(["org_admin", "coordinator", "technician", "reviewer"]),
});

export const reportFiltersSchema = z.object({
  group_by: z
    .enum(["organization", "location", "municipality", "event", "technician", "status", "result", "referral_status", "month"])
    .default("location"),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().catch(undefined),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().catch(undefined),
  location_id: z.uuid().optional().catch(undefined),
  municipality: z.string().max(80).optional().catch(undefined),
  event_id: z.uuid().optional().catch(undefined),
  technician_id: z.uuid().optional().catch(undefined),
  status: z
    .enum([
      "draft", "consent_pending", "images_pending", "ready_for_analysis", "analysis_in_progress", "analysis_failed",
      "result_available", "clinical_review_pending", "referral_required", "follow_up_in_progress", "completed", "cancelled",
    ])
    .optional()
    .catch(undefined),
  result: z
    .enum(["no_referable_dr_detected", "referable_dr_detected", "vision_threatening_dr_suspected", "ungradable", "analysis_error"])
    .optional()
    .catch(undefined),
});
export type ReportFilters = z.infer<typeof reportFiltersSchema>;
