import { describe, expect, it } from "vitest";
import { MockRetinalAIProvider, MOCK_LIMITATIONS } from "@/lib/ai/mock-provider";
import { ProviderError, type RetinalImageInput, type SubmitRetinalStudyInput } from "@/lib/ai/types";
import { AuthorizedRetinalAIProviderAdapter } from "@/lib/ai/authorized-provider-adapter";

const img = (eye: "right" | "left", brightness = 80): RetinalImageInput => ({
  eye,
  mimeType: "image/jpeg",
  sha256: "a".repeat(64),
  width: 1024,
  height: 1024,
  qualityFlags: { mean_brightness: brightness },
  getBytes: async () => new Uint8Array(),
});
const input = (over: Partial<SubmitRetinalStudyInput> = {}): SubmitRetinalStudyInput => ({
  idempotencyKey: crypto.randomUUID(),
  studyReference: crypto.randomUUID(),
  images: [img("right"), img("left")],
  ...over,
});

describe("MockRetinalAIProvider", () => {
  it("es determinista según el identificador del estudio", () => {
    const ref = "11111111-2222-3333-4444-555555555555";
    const a = MockRetinalAIProvider.resolveScenario({ studyReference: ref });
    const b = MockRetinalAIProvider.resolveScenario({ studyReference: ref });
    expect(a).toBe(b);
  });

  it.each([
    ["no_referable", "no_referable_dr_detected"],
    ["referable", "referable_dr_detected"],
    ["vision_threatening", "vision_threatening_dr_suspected"],
    ["ungradable", "ungradable"],
  ] as const)("escenario %s produce %s y se marca como simulado", async (scenario, expected) => {
    const p = new MockRetinalAIProvider();
    const sub = await p.submitStudy(input({ testScenario: scenario }));
    const res = await p.getResult(sub.externalStudyId);
    expect(res.state).toBe("completed");
    if (res.state === "completed") {
      expect(res.overallResult).toBe(expected);
      expect(res.isSimulated).toBe(true);
      expect(res.limitations).toBe(MOCK_LIMITATIONS);
      expect(res.rawResponse.simulated).toBe(true);
      expect(res.modelVersion).toMatch(/^mock-/);
    }
  });

  it("es idempotente: la misma clave devuelve el mismo estudio externo", async () => {
    const p = new MockRetinalAIProvider();
    const i = input({ testScenario: "referable" });
    const a = await p.submitStudy(i);
    const b = await p.submitStudy(i);
    expect(b.externalStudyId).toBe(a.externalStudyId);
    expect(b.status).toBe("duplicate");
  });

  it("simula error del proveedor", async () => {
    const p = new MockRetinalAIProvider();
    await expect(p.submitStudy(input({ testScenario: "provider_error" }))).rejects.toBeInstanceOf(ProviderError);
  });

  it("simula tiempo de espera (resultado pendiente)", async () => {
    const p = new MockRetinalAIProvider();
    const sub = await p.submitStudy(input({ testScenario: "timeout" }));
    expect((await p.getResult(sub.externalStudyId)).state).toBe("pending");
  });

  it("imágenes muy oscuras se consideran no evaluables en modo automático", async () => {
    const p = new MockRetinalAIProvider();
    const sub = await p.submitStudy(input({ images: [img("right", 8), img("left")] }));
    const res = await p.getResult(sub.externalStudyId);
    expect(res.state === "completed" && res.overallResult).toBe("ungradable");
  });

  it("exige imágenes de ambos ojos", async () => {
    const p = new MockRetinalAIProvider();
    await expect(p.submitStudy(input({ images: [img("right"), img("right")] }))).rejects.toThrow(/ambos ojos/);
  });

  it("simula latencia", async () => {
    const p = new MockRetinalAIProvider({ latencyMs: 50 });
    const t = Date.now();
    await p.submitStudy(input({ testScenario: "no_referable" }));
    expect(Date.now() - t).toBeGreaterThanOrEqual(45);
  });

  it("valida su configuración como simulada", async () => {
    const v = await new MockRetinalAIProvider().validateConfiguration();
    expect(v.ok).toBe(true);
    expect(v.isSimulated).toBe(true);
  });
});

describe("Adaptador de proveedor autorizado (estructura)", () => {
  it("no está implementado y no inventa endpoints", async () => {
    const a = new AuthorizedRetinalAIProviderAdapter({});
    await expect(a.submitStudy(input())).rejects.toBeInstanceOf(ProviderError);
    const v = await a.validateConfiguration();
    expect(v.ok).toBe(false);
    expect(v.messages.join(" ")).toMatch(/URL base/);
  });
});
