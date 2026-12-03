import { cn } from "@/lib/utils";

export type StatusBadgeStatus =
  | "PAID"
  | "PARTIAL"
  | "UNPAID"
  | "DRAFT"
  | "FINAL"
  | "CANCELLED";

const statusStyles: Record<StatusBadgeStatus, string> = {
  PAID: "bg-status-paid-bg text-status-paid",
  PARTIAL: "bg-status-partial-bg text-status-partial",
  UNPAID: "bg-status-unpaid-bg text-status-unpaid",
  DRAFT: "bg-status-draft-bg text-status-draft",
  FINAL: "bg-status-final-bg text-status-final",
  CANCELLED: "bg-status-cancelled-bg text-status-cancelled",
};

const statusLabels: Record<StatusBadgeStatus, string> = {
  PAID: "Paid",
  PARTIAL: "Partial",
  UNPAID: "Unpaid",
  DRAFT: "Draft",
  FINAL: "Final",
  CANCELLED: "Cancelled",
};

export function StatusBadge({
  status,
  showIcon = false,
  className,
}: {
  status: StatusBadgeStatus;
  showIcon?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium",
        statusStyles[status],
        status === "CANCELLED" && "line-through",
        className,
      )}
    >
      {showIcon && (
        <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-current" />
      )}
      <span>{statusLabels[status]}</span>
    </span>
  );
}
