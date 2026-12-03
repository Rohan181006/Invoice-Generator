"use client";

import { signOut } from "next-auth/react";
import { Button } from "@/components/ui/button";

export function SignOutButton({ className }: { className?: string }) {
  return (
    <Button
      variant="outline"
      size="sm"
      className={className}
      onClick={() => void signOut({ callbackUrl: "/sign-in" })}
    >
      Sign out
    </Button>
  );
}
