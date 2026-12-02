import { REFERRAL_STATUS_LABELS, RESULT_LABELS, STATUS_LABELS } from "./labels";

export function groupLabel(groupBy: string, key: string, label: string): string {
  if (groupBy === "status") return STATUS_LABELS[key as keyof typeof STATUS_LABELS] ?? label;
  if (groupBy === "result") return key === "none" ? "Sin resultado" : RESULT_LABELS[key as keyof typeof RESULT_LABELS]?.title ?? label;
  if (groupBy === "referral_status") return key === "none" ? "Sin referido" : REFERRAL_STATUS_LABELS[key as keyof typeof REFERRAL_STATUS_LABELS] ?? label;
  return label;
}
