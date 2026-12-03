"use client";

import { Dialog } from "@/components/ui/dialog";

export function HelpCenterDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <div className="space-y-3">
        <h2 className="text-lg font-semibold text-heading">Help Center</h2>
        <p className="text-sm text-muted-foreground">
          Quick tips for creating GST-compliant invoices and monthly Tax Bills:
        </p>
        <ul className="space-y-2 text-sm text-foreground">
          <li>• Select a recipient in Bill to so their address and saved particulars load automatically.</li>
          <li>• Invoices auto-save continuously while you type and update the live preview sheet.</li>
          <li>• Use Reports to review monthly GMR Warehouse Charges and export the Excel register.</li>
        </ul>
      </div>
    </Dialog>
  );
}
