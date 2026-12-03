import { notFound } from "next/navigation";
import { UiShowcase } from "@/components/dev/ui-showcase";

export const dynamic = "force-dynamic";

export default function DevUiPage() {
  if (process.env.NODE_ENV === "production") {
    notFound();
  }

  return <UiShowcase />;
}
