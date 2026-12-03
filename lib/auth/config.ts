import type { NextAuthConfig } from "next-auth";

const PUBLIC_AUTH_ROUTES = new Set([
  "/sign-in",
  "/sign-up",
  "/login",
  "/signup",
  "/forgot-password",
  "/verify-code",
  "/reset-password",
]);

const PUBLIC_LEGAL_PREFIXES = [
  "/legal",
  "/terms",
  "/privacy",
  "/dpa",
  "/subprocessors",
  "/cookies",
  "/security",
];

function isPublicLegalPath(pathname: string): boolean {
  return PUBLIC_LEGAL_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

export const authConfig = {
  trustHost: true,
  secret: process.env.AUTH_SECRET,
  session: {
    strategy: "jwt",
    maxAge: 60 * 60 * 24 * 7,
  },
  cookies: {
    sessionToken: {
      options: {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: (process.env.AUTH_URL ?? "").startsWith("https://"),
      },
    },
  },
  pages: {
    signIn: "/sign-in",
    error: "/sign-in",
  },
  providers: [],
  callbacks: {
    authorized({ auth, request }) {
      const user = auth?.user;
      const authenticated = Boolean(user && user.id && !user.revoked);
      const { pathname } = request.nextUrl;

      if (
        pathname === "/api/health" ||
        pathname === "/api/legal/cookie" ||
        pathname.startsWith("/pdf-render") ||
        pathname.startsWith("/api/password") ||
        isPublicLegalPath(pathname)
      ) {
        return true;
      }

      if (PUBLIC_AUTH_ROUTES.has(pathname)) {
        if (!authenticated) {
          return true;
        }
        return Response.redirect(
          new URL(user?.tenantId ? "/dashboard" : "/onboarding", request.url),
        );
      }

      if (!authenticated) {
        if (pathname.startsWith("/api/")) {
          return Response.json({ error: "Unauthorized" }, { status: 401 });
        }
        return false;
      }

      if (user?.termsPrivacyCurrent === false) {
        if (pathname === "/consent" || pathname === "/api/legal/consent") {
          return true;
        }
        if (pathname.startsWith("/api/")) {
          return Response.json(
            { error: "Legal consent acceptance required", code: "CONSENT_REQUIRED" },
            { status: 403 },
          );
        }
        return Response.redirect(new URL("/consent", request.url));
      }

      // Google sign-ups have no tenant yet; force /onboarding until company creation finishes.
      if (!user?.tenantId) {
        if (
          pathname === "/onboarding" ||
          pathname === "/api/company/profile" ||
          pathname === "/consent" ||
          pathname === "/api/legal/consent"
        ) {
          return true;
        }
        if (pathname.startsWith("/api/")) {
          return Response.json({ error: "Company onboarding required" }, { status: 403 });
        }
        return Response.redirect(new URL("/onboarding", request.url));
      }

      // Block app/API access until current Terms, Privacy Policy, and Tenant DPA versions are accepted.
      if (user?.legalConsentCurrent === false) {
        if (
          pathname === "/consent" ||
          pathname === "/api/legal/consent" ||
          (!user.onboardingComplete &&
            (pathname === "/onboarding" || pathname === "/api/company/profile"))
        ) {
          return true;
        }
        if (pathname.startsWith("/api/")) {
          return Response.json(
            { error: "Updated legal consent required", code: "CONSENT_REQUIRED" },
            { status: 403 },
          );
        }
        const target = user.onboardingComplete ? "/consent" : "/onboarding";
        return Response.redirect(new URL(target, request.url));
      }

      return true;
    },
    jwt({ token, user }) {
      if (user) {
        token.id = user.id ?? token.sub ?? "";
        token.tenantId = user.tenantId ?? "";
        token.role = user.role;
        token.sessionVersion = user.sessionVersion ?? 0;
        token.onboardingComplete = Boolean(user.onboardingComplete);
        token.legalConsentCurrent = Boolean(user.legalConsentCurrent ?? true);
        token.termsPrivacyCurrent = Boolean(user.termsPrivacyCurrent ?? true);
        token.revoked = false;
      }
      return token;
    },
    session({ session, token }) {
      session.user.id = token.id ?? "";
      session.user.tenantId = token.tenantId ?? "";
      session.user.role = token.role;
      session.user.sessionVersion = token.sessionVersion ?? 0;
      session.user.onboardingComplete = Boolean(token.onboardingComplete);
      session.user.legalConsentCurrent = Boolean(token.legalConsentCurrent ?? true);
      session.user.termsPrivacyCurrent = Boolean(token.termsPrivacyCurrent ?? true);
      session.user.revoked = Boolean(token.revoked);
      return session;
    },
  },
} satisfies NextAuthConfig;
