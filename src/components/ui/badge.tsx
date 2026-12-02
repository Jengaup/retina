import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva("inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-sm font-semibold [&_svg]:size-4", {
  variants: {
    tone: {
      neutral: "border-border bg-muted text-foreground",
      info: "border-info/30 bg-info-bg text-info",
      success: "border-success/30 bg-success-bg text-success",
      warning: "border-warning/30 bg-warning-bg text-warning",
      attention: "border-attention/30 bg-attention-bg text-attention",
      danger: "border-destructive/30 bg-attention-bg text-destructive",
    },
  },
  defaultVariants: { tone: "neutral" },
});

export function Badge({ className, tone, ...props }: React.HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ tone }), className)} {...props} />;
}
