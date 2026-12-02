/**
 * Diccionarios de interfaz. El español es el idioma principal; el inglés está preparado.
 * Para traducir una pantalla, use t(lang, "clave") y añada la clave en ambos idiomas.
 */
const es = {
  "app.name": "RetinaRural PR",
  "app.tagline": "Coordinación de cernimientos de retina",
  "nav.dashboard": "Resumen",
  "nav.worklist": "Mi lista del día",
  "nav.patients": "Pacientes",
  "nav.events": "Jornadas",
  "nav.screenings": "Estudios",
  "nav.referrals": "Referidos",
  "nav.reports": "Reportes",
  "nav.notifications": "Avisos",
  "nav.admin": "Administración",
  "nav.audit": "Auditoría",
  "nav.signout": "Cerrar sesión",
  "nav.menu": "Menú",
  "conn.online": "En línea",
  "conn.offline": "Sin conexión",
  "conn.offline_detail": "Las acciones están deshabilitadas hasta recuperar la conexión. No se guardan datos médicos en el dispositivo.",
  "conn.slow": "Conexión lenta",
  "mvp.banner": "MVP de demostración. No use con pacientes reales hasta completar validación clínica, regulatoria, contractual y de seguridad.",
  "common.save": "Guardar",
  "common.cancel": "Cancelar",
  "common.loading": "Cargando…",
  "common.retry": "Reintentar",
} as const;

export type MessageKey = keyof typeof es;

const en: Record<MessageKey, string> = {
  "app.name": "RetinaRural PR",
  "app.tagline": "Retinal screening coordination",
  "nav.dashboard": "Overview",
  "nav.worklist": "My worklist",
  "nav.patients": "Patients",
  "nav.events": "Screening events",
  "nav.screenings": "Studies",
  "nav.referrals": "Referrals",
  "nav.reports": "Reports",
  "nav.notifications": "Alerts",
  "nav.admin": "Administration",
  "nav.audit": "Audit log",
  "nav.signout": "Sign out",
  "nav.menu": "Menu",
  "conn.online": "Online",
  "conn.offline": "Offline",
  "conn.offline_detail": "Actions are disabled until the connection returns. No medical data is stored on the device.",
  "conn.slow": "Slow connection",
  "mvp.banner": "Demo MVP. Do not use with real patients until clinical, regulatory, contractual and security validation is complete.",
  "common.save": "Save",
  "common.cancel": "Cancel",
  "common.loading": "Loading…",
  "common.retry": "Retry",
};

const dictionaries = { es, en } as const;
export type Lang = keyof typeof dictionaries;

export function t(lang: Lang, key: MessageKey): string {
  return dictionaries[lang][key] ?? es[key];
}
