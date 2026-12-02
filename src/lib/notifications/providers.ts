import { assertSafeExternalMessage, type RenderedTemplate } from "./templates";

export type ExternalChannel = "sms" | "whatsapp" | "email";

export interface OutboundMessage {
  channel: ExternalChannel;
  /** Destino ya resuelto en el servidor. Nunca se registra completo en bitácoras. */
  to: string;
  content: RenderedTemplate;
  idempotencyKey: string;
}

export interface SendResult {
  status: "simulated_sent" | "sent" | "failed";
  providerMessageId?: string;
  detail?: string;
}

export interface NotificationProvider {
  readonly key: string;
  readonly channels: readonly ExternalChannel[];
  send(message: OutboundMessage): Promise<SendResult>;
}

/** Proveedor simulado: no envía nada fuera del sistema. */
export class MockNotificationProvider implements NotificationProvider {
  readonly key = "mock";
  readonly channels = ["sms", "whatsapp", "email"] as const;
  readonly sent: OutboundMessage[] = [];

  async send(message: OutboundMessage): Promise<SendResult> {
    assertSafeExternalMessage(message.content.title + " " + message.content.body);
    this.sent.push(message);
    return { status: "simulated_sent", providerMessageId: `MOCK-${message.idempotencyKey.slice(0, 8)}`, detail: "Simulado: no se envió ningún mensaje real" };
  }
}

/**
 * Adaptadores futuros. Requieren contrato, consentimiento del paciente para el canal,
 * plantillas aprobadas (WhatsApp) y credenciales en variables de entorno del servidor.
 */
abstract class NotConfiguredProvider implements NotificationProvider {
  abstract readonly key: string;
  abstract readonly channels: readonly ExternalChannel[];
  async send(message: OutboundMessage): Promise<SendResult> {
    assertSafeExternalMessage(message.content.title + " " + message.content.body);
    return { status: "failed", detail: `Proveedor ${this.key} no configurado` };
  }
}
export class SmsProviderAdapter extends NotConfiguredProvider {
  readonly key = "sms";
  readonly channels = ["sms"] as const;
}
export class WhatsAppProviderAdapter extends NotConfiguredProvider {
  readonly key = "whatsapp";
  readonly channels = ["whatsapp"] as const;
}
export class EmailProviderAdapter extends NotConfiguredProvider {
  readonly key = "email";
  readonly channels = ["email"] as const;
}
