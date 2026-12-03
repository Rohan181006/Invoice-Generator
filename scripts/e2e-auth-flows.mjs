import { execSync, spawn } from "node:child_process";
import crypto from "node:crypto";
import http from "node:http";
import net from "node:net";
import mongoose from "mongoose";
import { chromium } from "playwright";

if (process.env.MONGODB_URI === undefined) {
  try {
    process.loadEnvFile(".env");
  } catch {
    void 0;
  }
}

const APP_PORT = 3199;
const OIDC_PORT = 4199;
const SMTP_PORT = 2525;
const APP_URL = `http://localhost:${APP_PORT}`;
const OIDC_URL = `http://127.0.0.1:${OIDC_PORT}`;

function createSmtpCaptureServer() {
  const messages = [];
  const server = net.createServer((socket) => {
    socket.setEncoding("utf8");
    let buffer = "";
    let inData = false;
    let currentData = "";

    socket.write("220 mock-smtp.local ESMTP\r\n");

    socket.on("data", (chunk) => {
      buffer += chunk;
      while (buffer.includes("\n")) {
        const nl = buffer.indexOf("\n");
        const line = buffer.slice(0, nl).replace(/\r$/, "");
        buffer = buffer.slice(nl + 1);

        if (inData) {
          if (line === ".") {
            inData = false;
            messages.push(currentData);
            currentData = "";
            socket.write("250 OK: message queued\r\n");
          } else {
            currentData += `${line.startsWith("..") ? line.slice(1) : line}\n`;
          }
          continue;
        }

        const upper = line.toUpperCase();
        if (upper.startsWith("EHLO") || upper.startsWith("HELO")) {
          socket.write("250-mock-smtp.local\r\n250 AUTH PLAIN LOGIN\r\n");
        } else if (upper.startsWith("AUTH PLAIN")) {
          socket.write("235 Authentication succeeded\r\n");
        } else if (upper.startsWith("AUTH LOGIN")) {
          socket.write("334 VXNlcm5hbWU6\r\n");
        } else if (upper === "C210CC10ZXN0" || (!upper.startsWith("MAIL") && !upper.startsWith("RCPT") && !upper.startsWith("DATA") && !upper.startsWith("QUIT") && !upper.startsWith("RSET") && !upper.startsWith("NOOP") && buffer.length === 0 && line.length > 0 && !line.includes(":"))) {
          socket.write("235 Authentication succeeded\r\n");
        } else if (upper.startsWith("MAIL FROM:") || upper.startsWith("RCPT TO:") || upper.startsWith("RSET") || upper.startsWith("NOOP")) {
          socket.write("250 OK\r\n");
        } else if (upper === "DATA") {
          inData = true;
          currentData = "";
          socket.write("354 End data with <CR><LF>.<CR><LF>\r\n");
        } else if (upper === "QUIT") {
          socket.write("221 Bye\r\n");
          socket.end();
        } else {
          socket.write("250 OK\r\n");
        }
      }
    });
  });

  return {
    messages,
    start: () => new Promise((resolve) => server.listen(SMTP_PORT, "127.0.0.1", resolve)),
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

function createMockOidcServer(testIdentity) {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
  const jwk = publicKey.export({ format: "jwk" });
  const publicJwk = { ...jwk, kid: "mock-key-1", use: "sig", alg: "RS256" };
  const authCodes = new Map();

  function signJwt(payload) {
    const header = Buffer.from(
      JSON.stringify({ alg: "RS256", typ: "JWT", kid: "mock-key-1" }),
      "utf8",
    ).toString("base64url");
    const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
    const signer = crypto.createSign("RSA-SHA256");
    signer.update(`${header}.${body}`);
    const sig = signer.sign(privateKey).toString("base64url");
    return `${header}.${body}.${sig}`;
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", OIDC_URL);

    if (url.pathname === "/.well-known/openid-configuration") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          issuer: OIDC_URL,
          authorization_endpoint: `${OIDC_URL}/oauth2/v2/auth`,
          token_endpoint: `${OIDC_URL}/oauth2/token`,
          userinfo_endpoint: `${OIDC_URL}/oauth2/userinfo`,
          jwks_uri: `${OIDC_URL}/oauth2/jwks`,
          response_types_supported: ["code"],
          subject_types_supported: ["public"],
          id_token_signing_alg_values_supported: ["RS256"],
          code_challenge_methods_supported: ["S256"],
        }),
      );
      return;
    }

    if (url.pathname === "/oauth2/jwks") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ keys: [publicJwk] }));
      return;
    }

    if (url.pathname === "/oauth2/v2/auth") {
      const redirectUri = url.searchParams.get("redirect_uri");
      const state = url.searchParams.get("state");
      const nonce = url.searchParams.get("nonce");
      const scope = url.searchParams.get("scope");
      const codeChallenge = url.searchParams.get("code_challenge");
      const codeChallengeMethod = url.searchParams.get("code_challenge_method");
      if (!redirectUri || !state || codeChallengeMethod !== "S256" || !codeChallenge) {
        res.writeHead(400);
        res.end("Missing PKCE/state");
        return;
      }
      if (!scope?.includes("openid") || !scope.includes("email") || !scope.includes("profile")) {
        res.writeHead(400);
        res.end("Unexpected scope");
        return;
      }
      const code = crypto.randomBytes(16).toString("hex");
      authCodes.set(code, { nonce, codeChallenge });
      const callbackUrl = new URL(redirectUri);
      callbackUrl.searchParams.set("code", code);
      callbackUrl.searchParams.set("state", state);
      res.writeHead(302, { Location: callbackUrl.toString() });
      res.end();
      return;
    }

    if (url.pathname === "/oauth2/token" && req.method === "POST") {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const bodyStr = Buffer.concat(chunks).toString("utf8");
      const params = new URLSearchParams(bodyStr);
      const code = params.get("code") ?? "";
      const verifier = params.get("code_verifier") ?? "";
      const record = authCodes.get(code);
      if (!record) {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "invalid_grant" }));
        return;
      }
      const expectedChallenge = crypto
        .createHash("sha256")
        .update(verifier)
        .digest("base64url");
      if (expectedChallenge !== record.codeChallenge) {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "invalid_pkce" }));
        return;
      }
      authCodes.delete(code);

      const now = Math.floor(Date.now() / 1000);
      const idToken = signJwt({
        iss: OIDC_URL,
        aud: "mock-google-client",
        azp: "mock-google-client",
        sub: testIdentity.sub,
        email: testIdentity.email,
        email_verified: true,
        name: testIdentity.name,
        picture: "",
        ...(record.nonce ? { nonce: record.nonce } : {}),
        iat: now,
        exp: now + 300,
      });

      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          access_token: "mock-access-token",
          token_type: "Bearer",
          expires_in: 300,
          id_token: idToken,
        }),
      );
      return;
    }

    if (url.pathname === "/oauth2/userinfo") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          sub: testIdentity.sub,
          email: testIdentity.email,
          email_verified: true,
          name: testIdentity.name,
          picture: "",
        }),
      );
      return;
    }

    res.writeHead(404);
    res.end();
  });

  return {
    start: () => new Promise((resolve) => server.listen(OIDC_PORT, "127.0.0.1", resolve)),
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

async function waitForHealth(url) {
  for (let i = 0; i < 60; i += 1) {
    try {
      const res = await fetch(`${url}/api/health`);
      if (res.ok) return;
    } catch {
      void 0;
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error("App server did not become healthy");
}

function decodeQuotedPrintable(input) {
  return input
    .replace(/=\r?\n/g, "")
    .replace(/=([0-9A-Fa-f]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

async function main() {
  const uniqueSuffix = Date.now();
  const testEmail = `e2e.google.${uniqueSuffix}@example.com`;
  const testIdentity = {
    sub: `google-sub-${uniqueSuffix}`,
    email: testEmail,
    name: "E2E Google User",
  };
  const newPassword = "NewGooglePass1!";

  const smtp = createSmtpCaptureServer();
  const oidc = createMockOidcServer(testIdentity);
  await Promise.all([smtp.start(), oidc.start()]);

  const serverProc = spawn("npx", ["next", "start", "-p", String(APP_PORT)], {
    cwd: "d:/Project Invoice",
    shell: true,
    stdio: ["ignore", "pipe", "pipe"],
    env: {
      ...process.env,
      NODE_ENV: "production",
      AUTH_URL: APP_URL,
      NEXT_PUBLIC_APP_URL: APP_URL,
      AUTH_GOOGLE_ID: "mock-google-client",
      AUTH_GOOGLE_SECRET: "mock-google-secret",
      AUTH_GOOGLE_MOCK_ISSUER: OIDC_URL,
      SMTP_HOST: "127.0.0.1",
      SMTP_PORT: String(SMTP_PORT),
      SMTP_USER: "test",
      SMTP_PASS: "test",
      EMAIL_FROM: "Invoice Studio <noreply@test.local>",
    },
  });
  serverProc.stderr?.on("data", (chunk) => {
    const text = chunk.toString();
    if (text.trim()) console.error("[next stderr]", text.trim());
  });

  try {
    await waitForHealth(APP_URL);

    const browser = await chromium.launch({ headless: true });
    try {
      // 1. Google OAuth sign-up -> blocked to /onboarding -> complete onboarding -> /dashboard
      const googleCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const googlePage = await googleCtx.newPage();

      await googlePage.goto(`${APP_URL}/sign-in`, { waitUntil: "load" });
      await googlePage.getByRole("button", { name: "Continue with Google" }).click();
      await googlePage.waitForURL((url) => url.pathname === "/onboarding", { timeout: 20000 });

      // Middleware blocks /dashboard and /invoices while tenantless
      await googlePage.goto(`${APP_URL}/dashboard`, { waitUntil: "load" });
      await googlePage.waitForURL((url) => url.pathname === "/onboarding", { timeout: 10000 });

      // Fill OnboardingWizard (Step 1: Company details)
      await googlePage.fill("#name", `E2E Studio ${uniqueSuffix}`);
      await googlePage.fill("#email", `billing+${uniqueSuffix}@example.com`);
      await googlePage.getByRole("button", { name: "Continue" }).click();

      // Step 2: Address & tax
      await googlePage.getByText("Address & tax").waitFor({ state: "visible" });
      await googlePage.fill('[id="address.line1"]', "42 Residency Road");
      await googlePage.fill('[id="address.city"]', "Bengaluru");
      await googlePage.fill('[id="address.state"]', "Karnataka");
      await googlePage.fill('[id="address.stateCode"]', "29");
      await googlePage.fill('[id="address.pincode"]', "560025");
      await googlePage.getByRole("button", { name: "Continue" }).click();

      // Step 3: Bank & preferences -> Continue
      await googlePage.getByText("Bank & preferences").waitFor({ state: "visible" });
      await googlePage.getByRole("button", { name: "Continue" }).click();

      // Step 4: Finish setup -> Dashboard
      await googlePage.getByText("Branding", { exact: true }).waitFor({ state: "visible" });
      await googlePage.getByRole("button", { name: "Finish setup" }).click();
      await googlePage.waitForURL((url) => url.pathname === "/dashboard", { timeout: 15000 });

      // 2. Forgot-password flow in a separate browser context with captured SMTP email
      const resetCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const resetPage = await resetCtx.newPage();

      // Visiting /reset-password directly without cookie must redirect to /forgot-password
      await resetPage.goto(`${APP_URL}/reset-password`, { waitUntil: "load" });
      await resetPage.waitForURL((url) => url.pathname === "/forgot-password", { timeout: 10000 });

      await resetPage.goto(`${APP_URL}/sign-in`, { waitUntil: "load" });
      await resetPage.getByRole("link", { name: "Forgot password?" }).click();
      await resetPage.waitForURL((url) => url.pathname === "/forgot-password", { timeout: 10000 });

      await resetPage.fill('input[type="email"]', testEmail);
      await resetPage.getByRole("button", { name: "Send code" }).click();
      await resetPage.waitForURL((url) => url.pathname === "/verify-code", { timeout: 15000 });

      // Wait for mock SMTP server to receive verification code email
      let capturedCode = "";
      for (let i = 0; i < 30; i += 1) {
        const latestMsg = smtp.messages.find((m) => m.includes("Verification code:"));
        if (latestMsg) {
          const decoded = decodeQuotedPrintable(latestMsg);
          const match = decoded.match(/Verification code:\s*(\d{6})/);
          if (match?.[1]) {
            capturedCode = match[1];
            break;
          }
        }
        await new Promise((r) => setTimeout(r, 250));
      }
      if (!capturedCode) {
        throw new Error(`Did not capture verification code from mock SMTP. Messages: ${smtp.messages.length}`);
      }

      // Fill the 6 code boxes cleanly
      for (let i = 0; i < 6; i += 1) {
        await resetPage.getByLabel(`Digit ${i + 1} of 6`).fill(capturedCode[i]);
      }
      await resetPage.getByRole("button", { name: "Verify code" }).click();
      await resetPage.waitForURL((url) => url.pathname === "/reset-password", { timeout: 15000 });

      await resetPage.getByLabel("New password").fill(newPassword);
      await resetPage.getByLabel("Confirm password").fill(newPassword);
      await resetPage.getByRole("button", { name: "Reset password" }).click();
      await resetPage.waitForURL((url) => url.pathname === "/sign-in", { timeout: 15000 });

      // Verify success toast appears
      await resetPage.getByText("Password updated. Please sign in.").waitFor({ state: "visible" });

      // Verify old Google browser session was invalidated (sessionVersion increment)
      await googlePage.goto(`${APP_URL}/dashboard`, { waitUntil: "load" });
      await googlePage.waitForURL((url) => url.pathname.includes("sign-in"), { timeout: 15000 });

      // 3. Sign in with email + newly set password -> straight to /dashboard
      await resetPage.fill('input[type="email"]', testEmail);
      await resetPage.fill('input[type="password"]', newPassword);
      await Promise.all([
        resetPage.waitForURL((url) => url.pathname === "/dashboard", { timeout: 15000 }),
        resetPage.getByRole("button", { name: "Sign in" }).click(),
      ]);

      console.log("E2E auth flows passed: Google OAuth -> Onboarding -> Forgot/Verify/Reset -> Session Invalidation -> Credentials Sign-In.");
      await googleCtx.close();
      await resetCtx.close();
    } finally {
      await browser.close();
    }
  } finally {
    if (process.platform === "win32" && serverProc.pid) {
      try {
        execSync(`taskkill /PID ${serverProc.pid} /T /F`, { stdio: "ignore" });
      } catch {
        void 0;
      }
    } else {
      serverProc.kill("SIGTERM");
    }
    await Promise.all([smtp.close(), oidc.close()]);

    if (process.env.MONGODB_URI) {
      await mongoose.connect(process.env.MONGODB_URI);
      const db = mongoose.connection.db;
      const user = await db.collection("users").findOne({ email: testEmail });
      if (user) {
        if (user.tenantId) {
          await db.collection("tenants").deleteOne({ _id: user.tenantId });
          await db.collection("auditlogs").deleteMany({ tenantId: user.tenantId });
        }
        await db.collection("passwordresetrequests").deleteMany({ email: testEmail });
        await db.collection("passwordresettokens").deleteMany({ userId: user._id });
        await db.collection("users").deleteOne({ _id: user._id });
      }
      await mongoose.disconnect();
    }
  }
}

main().catch((err) => {
  console.error("E2E auth flows failed:", err);
  process.exit(1);
});
