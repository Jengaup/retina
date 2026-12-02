import type {
  ProviderResult,
  ProviderSubmission,
  RetinalAIProvider,
  SubmitRetinalStudyInput,
  ValidationResult,
} from "./types";
import { ProviderError } from "./types";

/**
 * ESTRUCTURA para conectar un sistema de IA de retina autorizado por la FDA.
 *
 * No contiene endpoints, credenciales ni formatos de ningún fabricante. Antes de implementarlo:
 *  1. Firmar contrato de servicio y Business Associate Agreement (BAA) con el proveedor.
 *  2. Obtener del proveedor su documentación oficial de integración (API, formatos, códigos de error).
 *  3. Confirmar la autorización FDA vigente, la cámara de fondo de ojo compatible y el uso indicado.
 *  4. Configurar el secreto en el servidor (variable indicada en integration_configs.secret_env_var).
 *  5. Mapear la respuesta del proveedor al tipo ProviderResult (ver normalize en este archivo).
 *  6. Validar con estudios de prueba del proveedor y documentar la validación clínica local.
 *
 * Ver docs/AI_PROVIDER_INTEGRATION.md.
 */
export interface AuthorizedProviderConfig {
  /** URL base indicada por el proveedor (no se incluye ninguna por defecto). */
  baseUrl?: string;
  /** Nombre de la variable de entorno del servidor que guarda la credencial. */
  secretEnvVar?: string;
  displayName?: string;
  timeoutMs?: number;
}

export class AuthorizedRetinalAIProviderAdapter implements RetinalAIProvider {
  readonly key = "fda_authorized";
  readonly displayName: string;

  constructor(private readonly config: AuthorizedProviderConfig) {
    this.displayName = config.displayName ?? "Proveedor autorizado (pendiente de configuración)";
  }

  private notImplemented(): never {
    throw new ProviderError(
      "El adaptador del proveedor autorizado no está implementado. Use el proveedor simulado o complete la integración.",
      false,
    );
  }

  async submitStudy(_input: SubmitRetinalStudyInput): Promise<ProviderSubmission> {
    void _input;
    // Implementación esperada:
    //  - Enviar solo un identificador pseudónimo (input.studyReference) y las imágenes.
    //  - Incluir input.idempotencyKey en el encabezado o campo que el proveedor indique.
    //  - Respetar config.timeoutMs y reintentos con retroceso exponencial solo para errores retryable.
    return this.notImplemented();
  }

  async getResult(_externalStudyId: string): Promise<ProviderResult> {
    void _externalStudyId;
    // Implementación esperada: consultar el estado o recibir webhook firmado y normalizar la respuesta.
    return this.notImplemented();
  }

  async validateConfiguration(): Promise<ValidationResult> {
    const messages: string[] = [];
    if (!this.config.baseUrl) messages.push("Falta la URL base del proveedor (documentación oficial del fabricante).");
    if (!this.config.secretEnvVar) messages.push("Falta el nombre de la variable de entorno con la credencial.");
    else if (!process.env[this.config.secretEnvVar]) messages.push(`La variable ${this.config.secretEnvVar} no está definida en el servidor.`);
    messages.push("El adaptador aún no está implementado. Requiere BAA, documentación del proveedor y validación.");
    return { ok: false, provider: this.key, isSimulated: false, messages };
  }
}
