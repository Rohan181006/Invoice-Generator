"use client";

import { ThemeProvider } from "next-themes";
import type { ReactNode } from "react";
import { CookieBanner } from "@/components/legal/cookie-banner";

export function Providers({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="light" enableSystem={false} disableTransitionOnChange>
      <CookieBanner />
      {children}
    </ThemeProvider>
  );
}
