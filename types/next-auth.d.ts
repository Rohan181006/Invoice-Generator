import type { Role } from "@/lib/tenancy/types";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      tenantId: string;
      role: Role;
      sessionVersion: number;
      onboardingComplete: boolean;
      revoked?: boolean;
      name?: string | null;
      email?: string | null;
      image?: string | null;
    };
  }

  interface User {
    tenantId: string;
    role: Role;
    sessionVersion: number;
    onboardingComplete: boolean;
  }
}

declare module "@auth/core/jwt" {
  interface JWT {
    loginMethod?: string;
    id: string;
    tenantId: string;
    role: Role;
    sessionVersion: number;
    onboardingComplete: boolean;
    revoked?: boolean;
  }
}
