import { expect, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { createHash } from "node:crypto";
import { config } from "dotenv";

config({ path: ".env.local", quiet: true });

export const PASSWORD = "RetinaDemo2026!";
export const U = {
  admin: "admin@montana.demo.test",
  coord: "coordinadora@montana.demo.test",
  tech: "tecnico@montana.demo.test",
  rev: "revisor@montana.demo.test",
  adminB: "admin@costasur.demo.test",
};
export const seedId = (s: string) => {
  const h = createHash("md5").update(s).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
};
/** Solo para preparar y verificar datos de prueba; la aplicación nunca usa esta clave en el navegador. */
export const serviceDb = () =>
  createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });

export async function login(page: Page, email: string) {
  await page.goto("/login");
  await page.locator("#email").fill(email);
  await page.locator("#password").fill(PASSWORD);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}

export async function logout(page: Page) {
  await page.context().clearCookies();
}

export async function uploadEye(page: Page, eye: "right" | "left", file: string) {
  await page.getByTestId(`file-${eye}`).setInputFiles(`public/demo-images/${file}`);
  await page.getByTestId(`confirm-upload-${eye}`).click();
}

export async function expectNoUploadError(page: Page, eye: "right" | "left") {
  await expect(page.getByTestId(`upload-error-${eye}`)).toHaveCount(0);
}
