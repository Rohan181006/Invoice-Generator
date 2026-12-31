"use client";

import { Label } from "@/components/ui/label";
import { RecipientDetail } from "@/lib/recipients/serialize";

export function RecipientSelector({
  recipients,
  value,
  onChange,
}: {
  recipients: RecipientDetail[];
  value: string;
  onChange: (recipientId: string) => void;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor="paymentRecipient">Recipient</Label>
      <select
        id="paymentRecipient"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="flex h-11 w-full rounded-[8px] border border-input bg-card px-3 text-sm text-foreground focus-visible:border-[1.5px] focus-visible:border-ring focus-visible:shadow-glow focus-visible:outline-none"
      >
        <option value="">Choose a recipient</option>
        {recipients.map((recipient) => (
          <option key={recipient.id} value={recipient.id}>
            {recipient.name}
          </option>
        ))}
      </select>
    </div>
  );
}
