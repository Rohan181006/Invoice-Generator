import { AlertCircle } from "lucide-react";
import { cn } from "@/lib/utils";

/** Inline validation/error message paired with an alert icon for WCAG clarity without separate error hues. */
export function FieldError({
  id,
  message,
  className,
}: {
  id?: string;
  message?: string | null;
  className?: string;
}) {
  if (!message) {
    return null;
  }
  return (
    <p
      id={id}
      role="alert"
      className={cn("flex items-start gap-1.5 text-xs font-medium text-destructive", className)}
    >
      <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{message}</span>
    </p>
  );
}
