import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/auth/session";
import { homePathFor } from "@/lib/domain/permissions";

export default async function Home() {
  const ctx = await getSessionContext();
  if (!ctx) redirect("/login");
  redirect(homePathFor(ctx.active.role));
}
