import type { Database } from "@/lib/supabase/database.types";

type E = Database["public"]["Enums"];

export const ROLE_LABELS: Record<E["app_role"], string> = {
  org_admin: "Administrador de organización",
  coordinator: "Coordinador clínico",
  technician: "Técnico de cernimiento",
  reviewer: "Revisor clínico",
};

export const STATUS_LABELS: Record<E["screening_status"], string> = {
  draft: "Borrador",
  consent_pending: "Falta consentimiento",
  images_pending: "Faltan imágenes",
  ready_for_analysis: "Listo para análisis",
  analysis_in_progress: "Analizando",
  analysis_failed: "Análisis falló",
  result_available: "Resultado disponible",
  clinical_review_pending: "Pendiente de revisión clínica",
  referral_required: "Requiere referido",
  follow_up_in_progress: "Seguimiento en curso",
  completed: "Completado",
  cancelled: "Cancelado",
};

/** Lenguaje claro y no alarmista. Nunca se presenta como diagnóstico. */
export const RESULT_LABELS: Record<E["ai_result"], { title: string; description: string; nextSteps: string }> = {
  no_referable_dr_detected: {
    title: "No se detectó retinopatía referible",
    description: "El cernimiento asistido por IA no encontró señales que requieran referido en este momento.",
    nextSteps: "Un revisor clínico debe confirmar el resultado. Se recomienda repetir el cernimiento en 12 meses.",
  },
  referable_dr_detected: {
    title: "Se sugiere evaluación por un especialista",
    description: "El cernimiento encontró señales que conviene evaluar con un optómetra u oftalmólogo.",
    nextSteps: "Un revisor clínico confirmará el resultado y se coordinará un referido.",
  },
  vision_threatening_dr_suspected: {
    title: "Se sugiere evaluación especializada prioritaria",
    description: "El cernimiento encontró señales que deben evaluarse pronto con un oftalmólogo.",
    nextSteps: "Revisión clínica prioritaria y referido urgente. Coordine la cita lo antes posible.",
  },
  ungradable: {
    title: "Imágenes no evaluables",
    description: "La calidad de las imágenes no permitió completar el cernimiento.",
    nextSteps: "Repita las imágenes. Si no es posible obtener imágenes evaluables, refiera para evaluación presencial.",
  },
  analysis_error: {
    title: "Error de análisis",
    description: "El proveedor no pudo procesar el estudio.",
    nextSteps: "Reintente el análisis o repita las imágenes.",
  },
};

export const QUALITY_LABELS: Record<E["image_quality"], string> = {
  good: "Buena",
  adequate: "Adecuada",
  poor: "Deficiente",
  ungradable: "No evaluable",
};

export const EYE_LABELS: Record<E["eye_side"], string> = { right: "Ojo derecho (OD)", left: "Ojo izquierdo (OI)" };

export const DECISION_LABELS: Record<E["review_decision"], string> = {
  no_referral_needed: "No requiere referido ahora",
  refer_routine: "Referir (rutina)",
  refer_urgent: "Referir (urgente)",
  repeat_imaging: "Repetir imágenes",
};

export const REFERRAL_STATUS_LABELS: Record<E["referral_status"], string> = {
  pending: "Pendiente",
  contacting: "Contactando paciente",
  scheduled: "Cita programada",
  completed: "Evaluación completada",
  declined: "Paciente declinó",
  unable_to_contact: "No se pudo contactar",
  cancelled: "Cancelado",
};

export const PRIORITY_LABELS: Record<E["referral_priority"], string> = {
  routine: "Rutina",
  priority: "Prioritario",
  urgent: "Urgente",
};

export const SPECIALTY_LABELS: Record<E["provider_specialty"], string> = {
  optometry: "Optometría",
  ophthalmology: "Oftalmología",
  retina_specialist: "Especialista en retina",
};

export const CONTACT_METHOD_LABELS: Record<E["contact_method"], string> = {
  phone: "Llamada telefónica",
  sms: "Mensaje de texto",
  whatsapp: "WhatsApp",
  email: "Correo electrónico",
  mail: "Correo postal",
};

export const FOLLOW_UP_OUTCOME_LABELS: Record<E["follow_up_outcome"], string> = {
  reached: "Se habló con el paciente",
  no_answer: "No contestó",
  voicemail: "Se dejó mensaje",
  wrong_number: "Número equivocado",
  declined: "Paciente declinó",
  scheduled: "Cita coordinada",
};

export const APPOINTMENT_STATUS_LABELS: Record<E["appointment_status"], string> = {
  scheduled: "Programada",
  completed: "Completada",
  no_show: "No asistió",
  cancelled: "Cancelada",
  rescheduled: "Reprogramada",
};

export const LOCATION_KIND_LABELS: Record<E["location_kind"], string> = {
  primary_clinic: "Clínica primaria",
  community_center: "Centro comunitario",
  elderly_center: "Centro de envejecientes",
  mobile_unit: "Unidad móvil",
  other: "Otro",
};

export const EVENT_STATUS_LABELS: Record<E["event_status"], string> = {
  planned: "Planificada",
  in_progress: "En curso",
  completed: "Completada",
  cancelled: "Cancelada",
};

export const ASSIGNMENT_STATUS_LABELS: Record<E["assignment_status"], string> = {
  pending: "Pendiente",
  checked_in: "Llegó",
  screened: "Cernimiento hecho",
  no_show: "No se presentó",
  cancelled: "Cancelado",
};

export const SEX_LABELS: Record<E["sex_recorded"], string> = { female: "Femenino", male: "Masculino", unknown: "No indicado" };
export const LANGUAGE_LABELS: Record<E["preferred_language"], string> = { es: "Español", en: "Inglés" };

export const PR_MUNICIPALITIES = [
  "Adjuntas", "Aguada", "Aguadilla", "Aguas Buenas", "Aibonito", "Añasco", "Arecibo", "Arroyo", "Barceloneta",
  "Barranquitas", "Bayamón", "Cabo Rojo", "Caguas", "Camuy", "Canóvanas", "Carolina", "Cataño", "Cayey", "Ceiba",
  "Ciales", "Cidra", "Coamo", "Comerío", "Corozal", "Culebra", "Dorado", "Fajardo", "Florida", "Guánica", "Guayama",
  "Guayanilla", "Guaynabo", "Gurabo", "Hatillo", "Hormigueros", "Humacao", "Isabela", "Jayuya", "Juana Díaz",
  "Juncos", "Lajas", "Lares", "Las Marías", "Las Piedras", "Loíza", "Luquillo", "Manatí", "Maricao", "Maunabo",
  "Mayagüez", "Moca", "Morovis", "Naguabo", "Naranjito", "Orocovis", "Patillas", "Peñuelas", "Ponce", "Quebradillas",
  "Rincón", "Río Grande", "Sabana Grande", "Salinas", "San Germán", "San Juan", "San Lorenzo", "San Sebastián",
  "Santa Isabel", "Toa Alta", "Toa Baja", "Trujillo Alto", "Utuado", "Vega Alta", "Vega Baja", "Vieques",
  "Villalba", "Yabucoa", "Yauco",
] as const;
