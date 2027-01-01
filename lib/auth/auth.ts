import { headers } from "next/headers";
import { cookies } from "next/headers";
import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import bcrypt from "bcryptjs";
import { connectToDatabase } from "@/lib/db/mongoose";
import { isEmailAllowedForDeployment } from "@/lib/env";
import { resolveGoogleUser, type GoogleOAuthProfile } from "@/lib/auth/google-account";
import { googleOnlyEnabled } from "@/lib/auth/google-policy";
import { finishGoogleLink, GOOGLE_LINK_COOKIE } from "@/services/access.service";
import { getUserSessionState } from "@/lib/auth/session-state";
import { UserModel } from "@/models/user.model";
import { loginSchema } from "@/schemas/auth";
import { authConfig } from "./config";
import { checkRateLimit, resetRateLimit } from "./rate-limit";
import { clientIp } from "./request-security";
import { writeAuditLog } from "@/services/audit.service";

const allowMockOidc =
  process.env.NODE_ENV !== "production" || process.env.E2E_ALLOW_MOCK_OIDC === "1";
const mockIssuerCandidate = process.env.AUTH_GOOGLE_MOCK_ISSUER?.trim();
const mockGoogleIssuer =
  allowMockOidc && mockIssuerCandidate && mockIssuerCandidate.startsWith("http://127.0.0.1:")
    ? mockIssuerCandidate
    : undefined;

const googleClientId = process.env.AUTH_GOOGLE_ID?.trim();
const googleClientSecret = process.env.AUTH_GOOGLE_SECRET?.trim();
const isGoogleConfigured = Boolean(googleClientId && googleClientSecret);

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  providers: [
    ...(isGoogleConfigured
      ? [
          Google({
            clientId: googleClientId!,
            clientSecret: googleClientSecret!,
            checks: ["pkce", "state"],
            authorization: {
              params: {
                scope: "openid email profile",
                prompt: "select_account",
              },
            },
            ...(mockGoogleIssuer ? { issuer: mockGoogleIssuer } : {}),
          }),
        ]
      : []),
    ...(!googleOnlyEnabled() ? [Credentials({
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(rawCredentials) {
        const parsed = loginSchema.safeParse(rawCredentials);
        if (!parsed.success) {
          return null;
        }

        const { email, password } = parsed.data;
        if (!isEmailAllowedForDeployment(email)) {
          return null;
        }
        const requestHeaders = await headers();
        const rateLimitKey = `login:${clientIp(requestHeaders)}:${email}`;
        const rateLimit = await checkRateLimit(rateLimitKey, {
          limit: 5,
          windowMs: 15 * 60 * 1000,
        });
        // Per-account bucket independent of the client-supplied IP, so rotating
        // X-Forwarded-For values cannot bypass the brute-force limit for one email.
        const accountRateLimitKey = `login-account:${email}`;
        const accountRateLimit = await checkRateLimit(accountRateLimitKey, {
          limit: 10,
          windowMs: 15 * 60 * 1000,
        });
        if (!rateLimit.allowed || !accountRateLimit.allowed) {
          return null;
        }

        await connectToDatabase();
        const user = await UserModel.findOne({ email }).select("+passwordHash");
        if (!user || !user.isActive || !user.passwordHash) {
          return null;
        }

        const passwordMatches = await bcrypt.compare(password, user.passwordHash);
        if (!passwordMatches) {
          return null;
        }

        await Promise.all([resetRateLimit(rateLimitKey), resetRateLimit(accountRateLimitKey)]);
        await UserModel.updateOne(
          { _id: user._id },
          { $set: { lastLoginAt: new Date() } },
        );
        const sessionState = await getUserSessionState(user._id.toString(), {
          bypassCache: true,
        });

        return {
          id: user._id.toString(),
          name: user.name,
          email: user.email,
          tenantId: sessionState?.tenantId ?? (user.tenantId ? user.tenantId.toString() : ""),
          role: user.role,
          sessionVersion: user.sessionVersion ?? 0,
          onboardingComplete: Boolean(user.onboardingComplete),
        };
      },
    })] : []),
  ],
  callbacks: {
    ...authConfig.callbacks,
    async signIn({ user, account, profile }) {
      if (account?.provider === "google") {
        const googleProfile = profile as GoogleOAuthProfile | undefined;
        const cookieStore = await cookies();
        const linkToken = cookieStore.get(GOOGLE_LINK_COOKIE)?.value;
        if (linkToken) {
          cookieStore.delete(GOOGLE_LINK_COOKIE);
          const sub = googleProfile?.sub;
          if (!sub || sub !== account.providerAccountId || googleProfile?.email_verified !== true ||
              !googleProfile.email || !isEmailAllowedForDeployment(googleProfile.email)) return false;
          try {
            const current = await auth();
            if (!current?.user?.id || current.user.revoked) return false;
            const linked = await finishGoogleLink(linkToken, sub, current.user.id);
            if (!linked) return false;
            user.id = linked._id.toString();
            user.name = linked.name;
            user.email = linked.email;
            user.tenantId = linked.tenantId?.toString() ?? "";
            user.role = linked.role;
            user.sessionVersion = linked.sessionVersion;
            user.onboardingComplete = Boolean(linked.onboardingComplete);
            return true;
          } catch {
            return false;
          }
        }
        const resolved = await resolveGoogleUser({
          profile: profile as GoogleOAuthProfile | undefined,
          providerAccountId: account.providerAccountId,
        });
        if (!resolved) {
          return false;
        }
        user.id = resolved.id;
        user.name = resolved.name;
        user.email = resolved.email;
        user.image = resolved.image;
        user.tenantId = resolved.tenantId;
        user.role = resolved.role;
        user.sessionVersion = resolved.sessionVersion;
        user.onboardingComplete = resolved.onboardingComplete;
        return true;
      }
      return true;
    },
    async jwt({ token, user, trigger, account }) {
      if (user) {
        token.loginMethod = account?.provider;
        token.id = user.id ?? token.sub ?? "";
        token.tenantId = user.tenantId ?? "";
        token.role = user.role;
        token.sessionVersion = user.sessionVersion ?? 0;
        token.onboardingComplete = Boolean(user.onboardingComplete);
        token.revoked = false;
        return token;
      }

      if (!token.id || token.revoked || (googleOnlyEnabled() && token.loginMethod !== "google")) {
        return { ...token, id: "", tenantId: "", revoked: true };
      }

      // Check sessionVersion and latest tenantId/onboardingComplete in Node runtime.
      const dbUser = await getUserSessionState(token.id, {
        bypassCache: trigger === "update" || !token.tenantId,
      });

      if (
        !dbUser ||
        !dbUser.isActive ||
        dbUser.sessionVersion !== (token.sessionVersion ?? 0)
      ) {
        return { ...token, id: "", tenantId: "", revoked: true };
      }

      token.tenantId = dbUser.tenantId;
      token.role = dbUser.role;
      token.sessionVersion = dbUser.sessionVersion;
      token.onboardingComplete = dbUser.onboardingComplete;
      token.revoked = false;
      return token;
    },
    session({ session, token }) {
      if (token.revoked || !token.id) {
        return {
          ...session,
          user: {
            id: "",
            tenantId: "",
            role: "STAFF",
            sessionVersion: -1,
            onboardingComplete: false,
            revoked: true,
          },
        };
      }
      session.user.id = token.id ?? "";
      session.user.tenantId = token.tenantId ?? "";
      session.user.role = token.role;
      session.user.sessionVersion = token.sessionVersion ?? 0;
      session.user.onboardingComplete = Boolean(token.onboardingComplete);
      session.user.revoked = Boolean(token.revoked);
      return session;
    },
  },
  events: {
    async signIn({ user, account }) {
      if (user.id && user.tenantId && account?.provider !== "google") {
        await writeAuditLog({
          tenantId: user.tenantId,
          userId: user.id,
          action: "LOGIN",
          entity: "User",
          entityId: user.id,
        });
      }
    },
  },
});
