import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { MockNotificationProvider, type ExternalChannel, type NotificationProvider } from "./providers";
import { renderTemplate, type TemplateKey } from "./templates";

const globalForN = globalThis as unknown as { __mockNotifications?: MockNotificationProvider };

function providerFor(): NotificationProvider {
  // MVP: solo proveedor simulado. Ver docs/NOTIFICATIONS.md para adaptadores reales.
  globalForN.__mockNotifications ??= new MockNotificationProvider();
  return globalForN.__mockNotifications;
}

/**
 * Procesa notificaciones externas en cola para una organización (ya autorizada por el llamador).
 * Solo se envían recordatorios logísticos; nunca resultados ni información clínica.
 */
export async function dispatchQueuedNotifications(organizationId: string): Promise<{ processed: number; blocked: number }> {
  const admin = createAdminClient();
  const { data: queued } = await admin
    .from("notifications")
    .select("id, channel, template_key, payload, patient_id, related_entity_id, organizations(name)")
    .eq("organization_id", organizationId)
    .eq("status", "queued")
    .neq("channel", "internal")
    .limit(100);

  const provider = providerFor();
  let processed = 0;
  let blocked = 0;
  for (const n of queued ?? []) {
    const { data: patient } = await admin.from("patients").select("phone, preferred_language").eq("id", n.patient_id!).single();
    if (!patient?.phone) {
      await admin.from("notifications").update({ status: "blocked", status_detail: "Paciente sin teléfono registrado" }).eq("id", n.id);
      blocked++;
      continue;
    }
    const vars: Record<string, string> = { org: n.organizations?.name ?? "" };
    if (n.template_key === "appointment.reminder" && n.related_entity_id) {
      const { data: appt } = await admin
        .from("appointments")
        .select("scheduled_for, referral_providers(address, municipality, phone)")
        .eq("id", n.related_entity_id)
        .single();
      if (appt) {
        vars.date = new Date(appt.scheduled_for).toLocaleString("es-PR", { dateStyle: "long", timeStyle: "short", timeZone: "America/Puerto_Rico" });
        // Solo dirección: el nombre del especialista podría revelar información clínica.
        vars.place = [appt.referral_providers?.address, appt.referral_providers?.municipality].filter(Boolean).join(", ");
        vars.phone = appt.referral_providers?.phone ?? "";
      }
    }
    try {
      const content = renderTemplate(n.template_key as TemplateKey, patient.preferred_language, vars);
      const res = await provider.send({ channel: n.channel as ExternalChannel, to: patient.phone, content, idempotencyKey: n.id });
      await admin
        .from("notifications")
        .update({ status: res.status, status_detail: res.detail ?? null, provider_message_id: res.providerMessageId ?? null, sent_at: new Date().toISOString() })
        .eq("id", n.id);
      processed++;
    } catch (e) {
      await admin
        .from("notifications")
        .update({ status: "blocked", status_detail: e instanceof Error ? e.message.slice(0, 200) : "Bloqueado" })
        .eq("id", n.id);
      blocked++;
    }
  }
  return { processed, blocked };
}
