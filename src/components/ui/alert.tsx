import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const alertVariants = cva("relative w-full rounded-lg border-2 p-4 text-base [&>svg]:absolute [&>svg]:left-4 [&>svg]:top-4 [&>svg]:size-5 [&>svg~*]:pl-8", {
  variants: {
    tone: {
      info: "border-info/40 bg-info-bg text-info",
      success: "border-success/40 bg-success-bg text-success",
      warning: "border-warning/40 bg-warning-bg text-warning",
      attention: "border-attention/40 bg-attention-bg text-attention",
      danger: "border-destructive/50 bg-attention-bg text-destructive",
    },
  },
  defaultVariants: { tone: "info" },
});

export function Alert({ className, tone, ...props }: React.HTMLAttributes<HTMLDivElement> & VariantProps<typeof alertVariants>) {
  return <div role={tone === "danger" ? "alert" : "status"} className={cn(alertVariants({ tone }), className)} {...props} />;
}
export function AlertTitle({ className, ...props }: React.HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn("font-semibold leading-tight mb-1", className)} {...props} />;
}
export function AlertDescription({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("text-sm text-foreground [&_p]:leading-relaxed", className)} {...props} />;
}
