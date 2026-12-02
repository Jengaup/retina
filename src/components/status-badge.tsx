import { AlertTriangle, CheckCircle2, Clock, FileEdit, Loader2, RotateCcw, Send, Stethoscope, XCircle, Camera, ShieldCheck, Eye } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { STATUS_LABELS, RESULT_LABELS, REFERRAL_STATUS_LABELS } from "@/lib/domain/labels";
import type { Database } from "@/lib/supabase/database.types";

type Status = Database["public"]["Enums"]["screening_status"];
type Result = Database["public"]["Enums"]["ai_result"];
type RefStatus = Database["public"]["Enums"]["referral_status"];

const STATUS_STYLE: Record<Status, { tone: "neutral" | "info" | "success" | "warning" | "attention" | "danger"; Icon: typeof Clock }> = {
  draft: { tone: "neutral", Icon: FileEdit },
  consent_pending: { tone: "warning", Icon: ShieldCheck },
  images_pending: { tone: "warning", Icon: Camera },
  ready_for_analysis: { tone: "info", Icon: Send },
  analysis_in_progress: { tone: "info", Icon: Loader2 },
  analysis_failed: { tone: "danger", Icon: RotateCcw },
  result_available: { tone: "info", Icon: Eye },
  clinical_review_pending: { tone: "info", Icon: Stethoscope },
  referral_required: { tone: "attention", Icon: AlertTriangle },
  follow_up_in_progress: { tone: "attention", Icon: Clock },
  completed: { tone: "success", Icon: CheckCircle2 },
  cancelled: { tone: "neutral", Icon: XCircle },
};

/** El estado siempre se comunica con texto e ícono, no solo con color. */
export function StatusBadge({ status }: { status: Status }) {
  const { tone, Icon } = STATUS_STYLE[status];
  return (
    <Badge tone={tone} data-status={status}>
      <Icon aria-hidden="true" />
      {STATUS_LABELS[status]}
    </Badge>
  );
}

const RESULT_STYLE: Record<Result, { tone: "success" | "attention" | "warning" | "danger"; Icon: typeof Clock }> = {
  no_referable_dr_detected: { tone: "success", Icon: CheckCircle2 },
  referable_dr_detected: { tone: "attention", Icon: AlertTriangle },
  vision_threatening_dr_suspected: { tone: "danger", Icon: AlertTriangle },
  ungradable: { tone: "warning", Icon: RotateCcw },
  analysis_error: { tone: "warning", Icon: XCircle },
};

export function ResultBadge({ result }: { result: Result }) {
  const { tone, Icon } = RESULT_STYLE[result];
  return (
    <Badge tone={tone} data-result={result}>
      <Icon aria-hidden="true" />
      {RESULT_LABELS[result].title}
    </Badge>
  );
}

export function resultTone(result: Result) {
  return RESULT_STYLE[result].tone;
}

export function ReferralStatusBadge({ status }: { status: RefStatus }) {
  const tone = status === "completed" ? "success" : status === "pending" ? "warning" : ["declined", "unable_to_contact", "cancelled"].includes(status) ? "neutral" : "info";
  return <Badge tone={tone}>{REFERRAL_STATUS_LABELS[status]}</Badge>;
}
