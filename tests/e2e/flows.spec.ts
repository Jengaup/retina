import { expect, test, type Page } from "@playwright/test";
import { expectNoUploadError, login, seedId, serviceDb, U, uploadEye } from "./helpers";

const rand = () => Math.random().toString(36).slice(2, 7);

/** Coordinadora: crea paciente → inicia estudio → confirma identidad → consentimiento. Devuelve la URL del estudio. */
async function patientToImages(page: Page, firstName = `Ensayo${rand()}`) {
  // Fecha y apellido aleatorios: evita coincidir con pacientes de corridas anteriores.
  const dob = `19${40 + Math.floor(Math.random() * 40)}-${String(1 + Math.floor(Math.random() * 12)).padStart(2, "0")}-${String(1 + Math.floor(Math.random() * 28)).padStart(2, "0")}`;
  await page.goto("/patients/new");
  await page.locator("html[data-hydrated]").waitFor({ state: "attached" });
  await page.locator("#first_name").fill(firstName);
  await page.locator("#last_name").fill(`Prueba${rand()} Demo`);
  await page.locator("#date_of_birth").fill(dob);
  await page.locator("#date_of_birth").press("Tab");
  await page.locator("#phone").fill(`787-555-${String(Math.floor(1000 + Math.random() * 8999))}`);
  await page.locator("#municipality").selectOption("Jayuya");
  await expect(page.getByTestId("no-duplicates")).toBeVisible();
  await page.getByRole("button", { name: "Registrar paciente" }).click();
  await page.waitForURL(/\/patients\/[0-9a-f-]{36}$/);

  await page.getByRole("button", { name: /Iniciar cernimiento/ }).click();
  await page.waitForURL(/\/screenings\/[0-9a-f-]{36}$/);
  const screeningUrl = page.url();

  await page.getByLabel("Verifiqué nombre y fecha de nacimiento con el paciente").check();
  await page.getByRole("button", { name: /Confirmar identidad/ }).click();
  await page.getByRole("link", { name: /Registrar consentimiento/ }).click();
  await page.waitForURL(/\/consent/);
  await page.locator("html[data-hydrated]").waitFor({ state: "attached" });
  await page.locator('input[name="accepts_reminders"]').check();
  await page.locator('input[name="understood"]').check();
  await page.getByRole("button", { name: "Registrar consentimiento" }).click();
  await page.waitForURL(screeningUrl);
  await expect(page.getByTestId("eye-right")).toBeVisible();
  return screeningUrl;
}

async function bothEyes(page: Page) {
  await uploadEye(page, "right", "fondo-od-demo.jpg");
  await expect(page.getByTestId("confirm-upload-right")).toHaveCount(0);
  await expectNoUploadError(page, "right");
  await uploadEye(page, "left", "fondo-oi-demo.png");
  await expect(page.getByTestId("submit-analysis")).toBeVisible();
}

async function analyze(page: Page, scenario: string) {
  await page.locator("#scenario").selectOption(scenario);
  await page.getByTestId("submit-analysis").click();
}

test.describe("inicio de sesión y roles", () => {
  for (const [email, role, home] of [
    [U.admin, "Administrador", /\/dashboard/],
    [U.coord, "Coordinador", /\/dashboard/],
    [U.tech, "Técnico", /\/worklist/],
    [U.rev, "Revisor", /\/(dashboard|screenings)/],
  ] as const) {
    test(`${email} entra con su rol`, async ({ page }) => {
      await login(page, email);
      await expect(page).toHaveURL(home);
      await expect(page.getByTestId("current-role")).toContainText(role);
      await expect(page.getByText(/no use (con|datos de) pacientes reales/i).first()).toBeVisible();
    });
  }

  test("el técnico no accede a auditoría ni administración", async ({ page }) => {
    await login(page, U.tech);
    await page.goto("/admin/audit");
    await expect(page).toHaveURL(/\/forbidden/);
    await page.goto("/referrals");
    await expect(page).toHaveURL(/\/forbidden/);
  });

  test("sin sesión redirige al inicio de sesión y la API responde 401", async ({ page, request }) => {
    await page.goto("/patients");
    await expect(page).toHaveURL(/\/login/);
    const r = await request.get(`/api/images/${seedId("x")}`, { maxRedirects: 0 });
    expect(r.status()).toBe(401);
  });
});

test.describe("aislamiento por organización (URL directa)", () => {
  test("un usuario de Costa Sur no abre pacientes ni estudios de Montaña", async ({ page }) => {
    await login(page, U.adminB);
    await expect(page.getByTestId("active-org")).toContainText("Costa Sur");
    const r = await page.goto(`/patients/${seedId("patient-9")}`);
    expect([404, 200]).toContain(r!.status());
    await expect(page.getByText(/no encontrad/i).first()).toBeVisible();
    await page.goto(`/screenings/${seedId("screening-9")}`);
    await expect(page.getByText(/no encontrad/i).first()).toBeVisible();
    const { data: img } = await serviceDb().from("eye_images").select("id").eq("organization_id", seedId("org-a")).limit(1).single();
    const res = await page.request.get(`/api/images/${img!.id}`, { maxRedirects: 0 });
    expect(res.status()).toBe(404);
  });
});

test.describe("duplicados", () => {
  test("advierte posibles duplicados y exige revisión antes de registrar", async ({ page }) => {
    const { data: p } = await serviceDb().from("patients").select("first_name,last_name,date_of_birth").eq("id", seedId("patient-3")).single();
    await login(page, U.coord);
    await page.goto("/patients/new");
  await page.locator("html[data-hydrated]").waitFor({ state: "attached" });
    await page.locator("#first_name").fill(p!.first_name);
    await page.locator("#last_name").fill(p!.last_name);
    await page.locator("#date_of_birth").fill(p!.date_of_birth);
    await page.locator("#date_of_birth").press("Tab");
    await page.locator("#municipality").selectOption("Utuado");
    await expect(page.getByTestId("duplicate-warning")).toBeVisible();
    await page.getByRole("button", { name: "Registrar paciente" }).click();
    await expect(page.getByText("Encontramos posibles duplicados")).toBeVisible();
    await expect(page).toHaveURL(/\/patients\/new/);
  });
});

test.describe("flujo móvil completo: paciente → referido completado", () => {
  test("coordinadora, revisor y seguimiento", async ({ page, browser, baseURL }) => {
    test.setTimeout(240_000);
    await login(page, U.coord);
    const screeningUrl = await patientToImages(page);

    // Archivo inválido: se rechaza en el servidor con mensaje claro.
    await uploadEye(page, "right", "invalido-no-es-imagen.jpg");
    await expect(page.getByTestId("upload-error-right")).toContainText(/Formato no permitido/);
    await uploadEye(page, "right", "invalida-vertical-demo.jpg");
    await expect(page.getByTestId("upload-error-right")).toContainText(/vertical/);

    await bothEyes(page);
    await analyze(page, "referable");
    const result = page.getByTestId("ai-result");
    await expect(result).toBeVisible({ timeout: 40_000 });
    await expect(result).toContainText(/no es un diagnóstico/i);
    await expect(result).toContainText(/SIMULADO|simulado/);
    await expect(result).toContainText(/mock-retina-0\.1\.0/);
    await expect(page.getByTestId("referral-section")).toBeVisible();

    // Revisor clínico
    const revCtx = await browser.newContext({ ...test.info().project.use, baseURL });
    const rev = await revCtx.newPage();
    await login(rev, U.rev);
    await rev.goto(screeningUrl);
    await rev.locator("html[data-hydrated]").waitFor({ state: "attached" });
    await rev.getByLabel(/Referir \(rutina\)|rutina/i).check();
    await rev.getByRole("button", { name: "Registrar revisión" }).click();
    await expect(rev.getByTestId("clinical-review")).toContainText(/Revisor|Referir/);
    await expect(rev.getByRole("button", { name: "Registrar revisión" })).toHaveCount(0);
    await revCtx.close();

    // Coordinadora: asigna proveedor y da seguimiento
    await page.goto(screeningUrl);
    await page.locator("html[data-hydrated]").waitFor({ state: "attached" });
    await page.locator("#provider_id").selectOption({ index: 1 });
    await page.getByRole("button", { name: /Guardar y abrir referido|Crear referido/ }).click();
    await page.waitForURL(/\/referrals\/[0-9a-f-]{36}$/);
    await page.locator("html[data-hydrated]").waitFor({ state: "attached" });
    await page.locator("#outcome").selectOption("reached");
    await page.getByRole("button", { name: "Registrar intento" }).click();
    await expect(page.getByTestId("follow-ups")).toContainText("Intentos de contacto (1)");
    const d = new Date(Date.now() + 5 * 864e5);
    const local = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}T09:30`;
    await page.locator("#scheduled_for").fill(local);
    await page.getByRole("button", { name: "Guardar cita" }).click();
    await page.getByRole("button", { name: "Registrar resultado de la cita" }).click();
    await page.getByRole("button", { name: "Marcar evaluación completada" }).click();
    await page.goto(screeningUrl);
    await expect(page.getByTestId("transition-history")).toContainText(/Completado/);

    const sid = screeningUrl.split("/").pop()!;
    const { data } = await serviceDb().from("screenings").select("status").eq("id", sid).single();
    expect(data!.status).toBe("completed");
  });
});

test.describe("fallas y repetición", () => {
  test("error del proveedor permite reintentar sin duplicar", async ({ page }) => {
    test.setTimeout(180_000);
    await login(page, U.coord);
    await patientToImages(page);
    await bothEyes(page);
    await analyze(page, "provider_error");
    await expect(page.getByTestId("analysis-error")).toBeVisible({ timeout: 40_000 });
    await page.locator("#scenario").selectOption("no_referable");
    await page.getByRole("button", { name: "Reintentar análisis" }).click();
    await expect(page.getByTestId("ai-result")).toBeVisible({ timeout: 40_000 });
    await expect(page.getByTestId("analysis-error")).toHaveCount(0);
  });

  test("resultado no evaluable solicita repetir imagen", async ({ page }) => {
    test.setTimeout(180_000);
    await login(page, U.coord);
    await patientToImages(page);
    await bothEyes(page);
    await analyze(page, "ungradable");
    await expect(page.getByTestId("ai-result")).toContainText(/no evaluable/i, { timeout: 40_000 });
    await page.getByTestId("retake-right").click();
    await expect(page.getByTestId("confirm-upload-right").or(page.getByTestId("file-right"))).toHaveCount(1);
    await uploadEye(page, "right", "fondo-od-demo.jpg");
    await expect(page.getByTestId("submit-analysis")).toBeVisible();
  });
});

test.describe("auditoría", () => {
  test("el administrador ve eventos y las imágenes se sirven con URL firmada", async ({ page }) => {
    await login(page, U.admin);
    const { data: img } = await serviceDb().from("eye_images").select("id").eq("organization_id", seedId("org-a")).limit(1).single();
    const res = await page.request.get(`/api/images/${img!.id}`, { maxRedirects: 0 });
    expect(res.status()).toBe(302);
    expect(res.headers()["location"]).toMatch(/token=/);
    await page.goto("/admin/audit");
    await expect(page.getByTestId("audit-table")).toContainText("view.eye_image");
  });
});
