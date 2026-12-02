import { beforeAll, describe, expect, it } from "vitest";
import { admin, anon, id, must, newPatient, ORG_A, ORG_B, screeningReadyForImages, signIn, uploadEye, USERS, type DB, LOC_A1 } from "./helpers";

let coordA: DB, coordB: DB, adminB: DB, techA: DB, tech2A: DB, revA: DB, adminA: DB;
beforeAll(async () => {
  [coordA, coordB, adminB, techA, tech2A, revA, adminA] = await Promise.all([
    signIn(USERS.coordA), signIn(USERS.coordB), signIn(USERS.adminB), signIn(USERS.techA), signIn(USERS.tech2A), signIn(USERS.revA), signIn(USERS.adminA),
  ]);
});

describe("1. Aislamiento entre organizaciones", () => {
  it("un usuario de la organización B no ve pacientes, estudios ni imágenes de A", async () => {
    const { data: pats } = await coordB.from("patients").select("organization_id");
    expect(pats!.length).toBeGreaterThan(0);
    expect(pats!.every((p) => p.organization_id === ORG_B)).toBe(true);
    const { data: one } = await coordB.from("patients").select("id").eq("id", id("patient-9")).maybeSingle();
    expect(one).toBeNull();
    const { data: scr } = await coordB.from("screenings").select("id").eq("organization_id", ORG_A);
    expect(scr).toEqual([]);
    const { data: imgs } = await adminB.from("eye_images").select("id").eq("organization_id", ORG_A);
    expect(imgs).toEqual([]);
    const { data: audit } = await adminB.from("audit_events").select("id").eq("organization_id", ORG_A).limit(1);
    expect(audit).toEqual([]);
  });

  it("no puede crear registros en otra organización", async () => {
    const { error } = await coordB.from("patients").insert({
      organization_id: ORG_A, first_name: "Intruso", last_name: "Demo", date_of_birth: "1970-01-01", municipality: "Ponce",
      preferred_contact_method: "phone", preferred_language: "es", diabetes_confirmed: true,
    });
    expect(error).not.toBeNull();
  });

  it("no puede ejecutar flujos sobre estudios de otra organización", async () => {
    const { error } = await coordB.rpc("cancel_screening", { p_screening_id: id("screening-1"), p_reason: "Prueba de aislamiento" });
    expect(error).not.toBeNull();
    const { error: e2 } = await adminB.rpc("dashboard_metrics", { p_organization_id: ORG_A });
    expect(e2).not.toBeNull();
  });

  it("no puede descargar imágenes de otra organización", async () => {
    const { data: img } = await admin().from("eye_images").select("storage_path").eq("organization_id", ORG_A).limit(1).single();
    const { data, error } = await adminB.storage.from("retinal-images").download(img!.storage_path);
    expect(data).toBeNull();
    expect(error).not.toBeNull();
    const signed = await adminB.storage.from("retinal-images").createSignedUrl(img!.storage_path, 60);
    expect(signed.data).toBeNull();
  });
});

describe("2. Restricciones por rol", () => {
  it("el técnico solo ve pacientes asignados", async () => {
    const { data } = await techA.from("patients").select("id");
    const ids = new Set(data!.map((p) => p.id));
    expect(ids.has(id("patient-1"))).toBe(true);
    expect(ids.has(id("patient-9"))).toBe(false);
    const { data: t2 } = await tech2A.from("patients").select("id").eq("id", id("patient-1")).maybeSingle();
    expect(t2).toBeNull();
  });

  it("el técnico no ve referidos, auditoría ni integraciones", async () => {
    expect((await techA.from("referrals").select("id")).data).toEqual([]);
    expect((await techA.from("audit_events").select("id").limit(1)).data).toEqual([]);
    expect((await techA.from("integration_configs").select("id")).data).toEqual([]);
  });

  it("solo el revisor clínico puede registrar la revisión", async () => {
    for (const c of [coordA, techA, adminA]) {
      const { error } = await c.rpc("submit_clinical_review", { p_screening_id: id("screening-9"), p_decision: "refer_routine" });
      expect(error).not.toBeNull();
    }
  });

  it("el revisor no gestiona referidos ni crea pacientes", async () => {
    const { error } = await revA.rpc("log_follow_up_attempt", { p_referral_id: id("referral-12"), p_method: "phone", p_outcome: "no_answer" });
    expect(error).not.toBeNull();
    const { error: e2 } = await revA.from("patients").insert({
      organization_id: ORG_A, first_name: "X", last_name: "Y", date_of_birth: "1970-01-01", municipality: "Utuado",
      preferred_contact_method: "phone", preferred_language: "es", diabetes_confirmed: true,
    });
    expect(e2).not.toBeNull();
  });

  it("solo el administrador ve la auditoría y cambia roles", async () => {
    expect((await coordA.from("audit_events").select("id").limit(1)).data).toEqual([]);
    expect((await adminA.from("audit_events").select("id").limit(1)).data!.length).toBe(1);
    const { data: m } = await adminA.from("organization_members").select("id").eq("organization_id", ORG_A).eq("role", "technician").limit(1).single();
    const { error } = await coordA.rpc("set_member_role", { p_member_id: m!.id, p_role: "org_admin", p_active: true });
    expect(error).not.toBeNull();
  });

  it("un usuario no puede cambiar su propio rol desde la tabla", async () => {
    const { error, data } = await techA.from("organization_members").update({ role: "org_admin" }).eq("organization_id", ORG_A).select();
    expect(error !== null || (data ?? []).length === 0).toBe(true);
  });

  it("los usuarios anónimos no leen nada", async () => {
    const a = anon();
    for (const t of ["patients", "screenings", "eye_images", "ai_assessments", "referrals", "integration_configs"] as const) {
      const { data } = await a.from(t).select("id").limit(1);
      expect(data ?? []).toEqual([]);
    }
  });
});

describe("3. Detección de duplicados", () => {
  it("detecta coincidencia por expediente, fecha de nacimiento + nombre y teléfono", async () => {
    const { data: p } = await coordA.from("patients").select("first_name,last_name,date_of_birth,medical_record_number,phone").eq("id", id("patient-3")).single();
    const res = await must(coordA.rpc("find_possible_duplicates", {
      p_organization_id: ORG_A, p_first_name: p!.first_name, p_last_name: p!.last_name, p_date_of_birth: p!.date_of_birth,
      p_medical_record_number: p!.medical_record_number ?? undefined, p_phone: p!.phone ?? undefined,
    }));
    expect(res[0]!.patient_id).toBe(id("patient-3"));
    expect(res[0]!.score).toBeGreaterThanOrEqual(100);
    expect(res[0]).not.toHaveProperty("phone");
  });

  it("detecta nombres similares con acentos distintos", async () => {
    const { data: p } = await coordA.from("patients").select("first_name,last_name,date_of_birth").eq("id", id("patient-3")).single();
    const strip = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toUpperCase();
    const res = await must(coordA.rpc("find_possible_duplicates", {
      p_organization_id: ORG_A, p_first_name: strip(p!.first_name), p_last_name: strip(p!.last_name), p_date_of_birth: p!.date_of_birth,
    }));
    expect(res.map((r) => r.patient_id)).toContain(id("patient-3"));
  });

  it("no detecta pacientes de otra organización y no combina registros automáticamente", async () => {
    const { data: pb } = await admin().from("patients").select("first_name,last_name,date_of_birth").eq("organization_id", ORG_B).limit(1).single();
    const res = await must(coordA.rpc("find_possible_duplicates", {
      p_organization_id: ORG_A, p_first_name: pb!.first_name, p_last_name: pb!.last_name, p_date_of_birth: pb!.date_of_birth,
    }));
    expect(res.every((r) => r.patient_id !== undefined)).toBe(true);
    const { data: orgB } = await admin().from("patients").select("id").eq("organization_id", ORG_B);
    const bIds = new Set(orgB!.map((x) => x.id));
    expect(res.some((r) => bIds.has(r.patient_id))).toBe(false);
    // Crear un paciente con los mismos datos que uno existente crea un registro separado.
    const before = (await coordA.from("patients").select("id", { count: "exact", head: true })).count!;
    await newPatient(coordA, { first_name: "Duplicado", last_name: "Intencional Demo" });
    await newPatient(coordA, { first_name: "Duplicado", last_name: "Intencional Demo" });
    const after = (await coordA.from("patients").select("id", { count: "exact", head: true })).count!;
    expect(after).toBe(before + 2);
  });

  it("no permite repetir el número de expediente en la organización", async () => {
    const { error } = await coordA.from("patients").insert({
      organization_id: ORG_A, first_name: "Otro", last_name: "Demo", date_of_birth: "1970-01-01", municipality: "Utuado",
      preferred_contact_method: "phone", preferred_language: "es", diabetes_confirmed: true, medical_record_number: "DEMO-0001", created_by: (await coordA.auth.getUser()).data.user!.id,
    });
    expect(error?.code).toBe("23505");
  });
});

describe("4. Consentimiento", () => {
  it("no se pueden subir imágenes ni analizar sin consentimiento", async () => {
    const patientId = await newPatient(coordA);
    const sid = await must(coordA.rpc("create_screening", { p_patient_id: patientId, p_location_id: LOC_A1 }));
    await must(coordA.rpc("confirm_screening_identity", { p_screening_id: sid }));
    await expect(uploadEye(coordA, ORG_A, sid, "right")).rejects.toBeTruthy();
    const { error } = await coordA.rpc("request_analysis", { p_screening_id: sid, p_idempotency_key: crypto.randomUUID() });
    expect(error).not.toBeNull();
  });

  it("al retirar el consentimiento se cancelan los estudios no analizados", async () => {
    const { patientId, screeningId } = await screeningReadyForImages(coordA);
    const { data: c } = await coordA.from("consents").select("id").eq("patient_id", patientId).eq("status", "granted").single();
    await must(coordA.rpc("withdraw_consent", { p_consent_id: c!.id, p_reason: "Paciente decidió no continuar" }));
    const { data: s } = await coordA.from("screenings").select("status").eq("id", screeningId).single();
    expect(s!.status).toBe("cancelled");
  });

  it("el consentimiento firmado no se puede editar", async () => {
    const { patientId } = await screeningReadyForImages(coordA);
    const { data: c } = await coordA.from("consents").select("id").eq("patient_id", patientId).single();
    const { error, data } = await coordA.from("consents").update({ signed_name: "Otro nombre" }).eq("id", c!.id).select();
    expect(error !== null || (data ?? []).length === 0).toBe(true);
  });
});

describe("14. Sin acceso público a imágenes", () => {
  it("el bucket es privado y las URLs públicas no funcionan", async () => {
    const { data: bucket } = await admin().storage.getBucket("retinal-images");
    expect(bucket!.public).toBe(false);
    const { data: img } = await admin().from("eye_images").select("storage_path").eq("organization_id", ORG_A).limit(1).single();
    const publicUrl = anon().storage.from("retinal-images").getPublicUrl(img!.storage_path).data.publicUrl;
    const res = await fetch(publicUrl);
    expect(res.ok).toBe(false);
    const dl = await anon().storage.from("retinal-images").download(img!.storage_path);
    expect(dl.data).toBeNull();
  });

  it("las URLs firmadas vencen y no se puede sobrescribir ni borrar imágenes", async () => {
    const { data: img } = await coordA.from("eye_images").select("storage_path").eq("organization_id", ORG_A).limit(1).single();
    const signed = await coordA.storage.from("retinal-images").createSignedUrl(img!.storage_path, 1);
    expect(signed.data?.signedUrl).toBeTruthy();
    expect((await fetch(signed.data!.signedUrl)).ok).toBe(true);
    await new Promise((r) => setTimeout(r, 2500));
    expect((await fetch(signed.data!.signedUrl)).ok).toBe(false);
    const rm = await coordA.storage.from("retinal-images").remove([img!.storage_path]);
    expect(rm.data ?? []).toEqual([]);
    const still = await admin().storage.from("retinal-images").download(img!.storage_path);
    expect(still.data).not.toBeNull();
    const up = await coordA.storage.from("retinal-images").upload(img!.storage_path, new Blob(["x"]), { upsert: true });
    expect(up.error).not.toBeNull();
  });

  it("no se pueden subir archivos fuera de la carpeta del estudio", async () => {
    const up = await coordA.storage.from("retinal-images").upload(`${ORG_A}/otro/${crypto.randomUUID()}.jpg`, new Blob(["x"]));
    expect(up.error).not.toBeNull();
  });
});
