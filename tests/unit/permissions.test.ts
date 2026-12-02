import { describe, expect, it } from "vitest";
import { can, homePathFor } from "@/lib/domain/permissions";

describe("permisos por rol (interfaz)", () => {
  it("el técnico captura pero no revisa, no gestiona referidos ni ve auditoría", () => {
    expect(can("technician", "screenings.capture")).toBe(true);
    expect(can("technician", "consent.record")).toBe(true);
    expect(can("technician", "screenings.review")).toBe(false);
    expect(can("technician", "referrals.manage")).toBe(false);
    expect(can("technician", "referrals.view")).toBe(false);
    expect(can("technician", "patients.create")).toBe(false);
    expect(can("technician", "audit.view")).toBe(false);
    expect(homePathFor("technician")).toBe("/worklist");
  });
  it("solo el revisor clínico registra revisiones", () => {
    expect(can("reviewer", "screenings.review")).toBe(true);
    expect(can("coordinator", "screenings.review")).toBe(false);
    expect(can("org_admin", "screenings.review")).toBe(false);
    expect(can("reviewer", "referrals.manage")).toBe(false);
  });
  it("solo el administrador ve la auditoría y configura integraciones", () => {
    expect(can("org_admin", "audit.view")).toBe(true);
    expect(can("org_admin", "admin.integrations")).toBe(true);
    expect(can("coordinator", "audit.view")).toBe(false);
  });
  it("sin rol no hay permisos", () => {
    expect(can(null, "dashboard.view")).toBe(false);
  });
});
