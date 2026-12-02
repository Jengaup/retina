import { describe, expect, it } from "vitest";
import { assertSafeExternalMessage, EXTERNAL_TEMPLATES, renderTemplate } from "@/lib/notifications/templates";
import { MockNotificationProvider } from "@/lib/notifications/providers";
import { csvCell, toCsv } from "@/lib/csv";
import { patientSchema, consentSchema, closeReferralSchema, referralSchema, eventSchema } from "@/lib/domain/schemas";
import { t } from "@/lib/i18n/messages";

describe("notificaciones", () => {
  it("las plantillas externas no contienen información clínica en ningún idioma", () => {
    for (const key of EXTERNAL_TEMPLATES) {
      for (const lang of ["es", "en"] as const) {
        const r = renderTemplate(key, lang, { date: "1 de enero", place: "Calle Demo 1, Utuado", phone: "787-555-0000", org: "Red Demo Salud" });
        expect(() => assertSafeExternalMessage(r.title + " " + r.body)).not.toThrow();
      }
    }
  });
  it("bloquea mensajes externos con resultados", async () => {
    const p = new MockNotificationProvider();
    await expect(
      p.send({ channel: "sms", to: "7875550000", idempotencyKey: crypto.randomUUID(), content: { title: "Resultado", body: "Su retinopatía…" } }),
    ).rejects.toThrow(/bloqueado/);
  });
  it("el proveedor simulado no envía mensajes reales", async () => {
    const p = new MockNotificationProvider();
    const r = await p.send({ channel: "sms", to: "7875550000", idempotencyKey: crypto.randomUUID(), content: renderTemplate("appointment.reminder", "es", {}) });
    expect(r.status).toBe("simulated_sent");
  });
});

describe("CSV", () => {
  it("neutraliza fórmulas y escapa comillas", () => {
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvCell('a "b", c')).toBe('"a ""b"", c"');
    expect(toCsv(["a"], [[1]])).toContain("a\r\n1");
  });
});

describe("esquemas de validación", () => {
  const base = {
    first_name: "Ana",
    last_name: "Demo",
    date_of_birth: "1960-02-03",
    preferred_contact_method: "phone" as const,
    municipality: "Utuado",
    preferred_language: "es" as const,
    diabetes_confirmed: true,
    needs_transport: false,
  };
  it("acepta un paciente mínimo", () => {
    expect(patientSchema.safeParse(base).success).toBe(true);
  });
  it("acepta identificadores de la base de datos sin versión RFC (semilla)", () => {
    expect(patientSchema.safeParse({ ...base, primary_location_id: "49ec6b14-bd02-35d8-01f4-1ba65190c2d1" }).success).toBe(true);
    expect(patientSchema.safeParse({ ...base, primary_location_id: "no-es-uuid" }).success).toBe(false);
    const seed = "3873adfb-30ab-d508-d7de-a69b7edab108";
    expect(referralSchema.safeParse({ screening_id: seed, provider_id: seed, priority: "routine", reason: "Motivo demo" }).success).toBe(true);
    expect(eventSchema.shape.location_id.safeParse(seed).success).toBe(true);
  });
  it("rechaza fechas futuras y teléfonos inválidos", () => {
    expect(patientSchema.safeParse({ ...base, date_of_birth: "2999-01-01" }).success).toBe(false);
    expect(patientSchema.safeParse({ ...base, phone: "abc" }).success).toBe(false);
  });
  it("el consentimiento requiere confirmación explícita", () => {
    expect(consentSchema.safeParse({ patient_id: crypto.randomUUID(), language: "es", signed_name: "Ana", understood: false, accepts_reminders: false }).success).toBe(false);
  });
  it("cerrar referido requiere justificación", () => {
    expect(closeReferralSchema.safeParse({ referral_id: crypto.randomUUID(), status: "declined", justification: "corto" }).success).toBe(false);
  });
  it("i18n tiene español e inglés", () => {
    expect(t("es", "nav.patients")).toBe("Pacientes");
    expect(t("en", "nav.patients")).toBe("Patients");
  });
});
