import { LogOut } from "lucide-react";
import { requireSession } from "@/lib/auth/session";
import { can } from "@/lib/domain/permissions";
import { ROLE_LABELS } from "@/lib/domain/labels";
import { serverEnv } from "@/lib/env";
import { AppNav, type NavItem } from "@/components/app-nav";
import { ConnectivityIndicator, ConnectivityProvider, OfflineNotice } from "@/components/connectivity";
import { IdleLogout } from "@/components/idle-logout";
import { MvpBanner } from "@/components/mvp-banner";
import { OrgSwitcher } from "@/components/org-switcher";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireSession();
  const role = ctx.active.role;
  const supabase = await createClient();
  const { count: unread } = await supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("recipient_user_id", ctx.userId)
    .is("read_at", null);

  const items: NavItem[] = [
    ...(can(role, "dashboard.view") ? [{ href: "/dashboard", label: "Resumen" }] : []),
    ...(role === "technician" ? [{ href: "/worklist", label: "Mi lista del día" }] : []),
    { href: "/patients", label: "Pacientes" },
    ...(can(role, "events.manage") || role === "technician" ? [{ href: "/events", label: "Jornadas" }] : []),
    { href: "/screenings", label: role === "reviewer" ? "Revisión clínica" : "Estudios" },
    ...(can(role, "referrals.view") ? [{ href: "/referrals", label: "Referidos" }] : []),
    ...(can(role, "reports.view") ? [{ href: "/reports", label: "Reportes" }] : []),
    { href: "/notifications", label: unread ? `Avisos (${unread})` : "Avisos" },
    ...(can(role, "admin.members") ? [{ href: "/admin", label: "Administración" }] : []),
  ];

  return (
    <ConnectivityProvider>
      <MvpBanner />
      <OfflineNotice />
      <header className="relative border-b border-border bg-card">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3 px-4 py-3">
          <div className="mr-auto min-w-0">
            <p className="text-lg font-bold text-primary">RetinaRural PR</p>
            <p className="truncate text-sm text-muted-foreground">
              {ctx.fullName} · <span data-testid="current-role">{ROLE_LABELS[role]}</span>
            </p>
          </div>
          <ConnectivityIndicator />
          <OrgSwitcher orgs={ctx.memberships.map((m) => ({ id: m.organization_id, name: m.organization_name }))} activeId={ctx.active.organization_id} />
          <form action="/auth/signout" method="post">
            <button type="submit" className="inline-flex min-h-11 items-center gap-2 rounded-lg border-2 border-input px-3 font-semibold hover:bg-muted">
              <LogOut className="size-5" aria-hidden="true" />
              <span>Salir</span>
            </button>
          </form>
          <div className="w-full lg:w-auto lg:basis-full">
            <AppNav items={items} />
          </div>
        </div>
        <p className="mx-auto max-w-6xl px-4 pb-2 text-sm text-muted-foreground" data-testid="active-org">
          {ctx.active.organization_name}
        </p>
      </header>
      <main id="contenido" className="mx-auto max-w-6xl px-4 py-6">
        {children}
      </main>
      <IdleLogout minutes={serverEnv().SESSION_IDLE_MINUTES} />
    </ConnectivityProvider>
  );
}
