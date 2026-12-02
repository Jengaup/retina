import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { runAnalysis } from "@/lib/ai/analysis-service";
import { MOCK_SCENARIOS } from "@/lib/ai/types";
import { friendlyError } from "@/lib/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const body = z.object({ idempotencyKey: z.uuid(), scenario: z.enum(MOCK_SCENARIOS).optional() });

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success || !z.uuid().safeParse(id).success) {
    return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  }
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Sesión expirada." }, { status: 401 });

  try {
    const outcome = await runAnalysis(supabase, id, parsed.data.idempotencyKey, parsed.data.scenario);
    return NextResponse.json(outcome, { status: outcome.error ? 502 : 200 });
  } catch (e) {
    const err = e as { code?: string; message?: string };
    const status = err.code === "42501" ? 403 : err.code === "P0002" ? 404 : 409;
    return NextResponse.json({ error: friendlyError(err) }, { status });
  }
}
