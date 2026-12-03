import Link from "next/link";
import { RecipientForm } from "@/components/recipients/recipient-form";
import { Button } from "@/components/ui/button";

export default function NewRecipientPage() {
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">New recipient</h1>
          <p className="text-sm text-muted-foreground">Add a customer to this workspace.</p>
        </div>
        <Button asChild variant="outline">
          <Link href="/recipients">Back to recipients</Link>
        </Button>
      </div>
      <RecipientForm />
    </div>
  );
}
