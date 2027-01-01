import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import path from "node:path";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server";

const ROOT = process.cwd();
const APP_PORT = Number(process.env.E2E_PORT || 3299);
const OIDC_PORT = Number(process.env.E2E_OIDC_PORT || 4199);
const SMTP_PORT = Number(process.env.E2E_SMTP_PORT || 2525);
const CTRL_PORT = Number(process.env.E2E_CTRL_PORT || 4198);
const APP_URL = `http://localhost:${APP_PORT}`;
const OIDC_URL = `http://127.0.0.1:${OIDC_PORT}`;

function closeServer(server) {
  return new Promise((resolve) => {
    server.close(resolve);
    server.closeAllConnections();
  });
}

function decodeQuotedPrintable(input) {
  return input
    .replace(/=\r?\n/g, "")
    .replace(/=([0-9A-Fa-f]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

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
            const decoded = decodeQuotedPrintable(currentData);
            const subject = decoded.match(/^Subject:\s*(.+)$/im)?.[1]?.trim() ?? "";
            const to = decoded.match(/^To:\s*(.+)$/im)?.[1]?.trim() ?? "";
            messages.push({
              to,
              subject,
              text: decoded,
              raw: currentData,
              receivedAt: new Date().toISOString(),
            });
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
        } else if (
          !upper.startsWith("MAIL") &&
          !upper.startsWith("RCPT") &&
          !upper.startsWith("DATA") &&
          !upper.startsWith("QUIT") &&
          !upper.startsWith("RSET") &&
          !upper.startsWith("NOOP") &&
          buffer.length === 0 &&
          line.length > 0 &&
          !line.includes(":")
        ) {
          socket.write("235 Authentication succeeded\r\n");
        } else if (
          upper.startsWith("MAIL FROM:") ||
          upper.startsWith("RCPT TO:") ||
          upper.startsWith("RSET") ||
          upper.startsWith("NOOP")
        ) {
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
    close: () => closeServer(server),
  };
}

function createMockOidcServer(identityState) {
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
      const codeChallenge = url.searchParams.get("code_challenge");
      const codeChallengeMethod = url.searchParams.get("code_challenge_method");
      if (!redirectUri || !state || codeChallengeMethod !== "S256" || !codeChallenge) {
        res.writeHead(400);
        res.end("Missing PKCE/state");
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
        sub: identityState.sub,
        email: identityState.email,
        email_verified: identityState.email_verified,
        name: identityState.name,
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
          sub: identityState.sub,
          email: identityState.email,
          email_verified: identityState.email_verified,
          name: identityState.name,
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
    close: () => closeServer(server),
  };
}

function createControlServer({ smtp, identityState, mongoUri }) {
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", `http://127.0.0.1:${CTRL_PORT}`);
    if (req.method === "GET" && url.pathname === "/emails") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ messages: smtp.messages }));
      return;
    }
    if (req.method === "POST" && url.pathname === "/emails/clear") {
      smtp.messages.length = 0;
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
      return;
    }
    if (req.method === "POST" && url.pathname === "/onboarding/complete") {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const data = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      if (!mongoose.Types.ObjectId.isValid(data.tenantId)) {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Invalid tenantId" }));
        return;
      }
      const tenantId = new mongoose.Types.ObjectId(data.tenantId);
      const db = mongoose.connection.db;
      const [tenantResult, userResult] = await Promise.all([
        db.collection("tenants").updateOne({ _id: tenantId }, { $set: { onboardingCompleted: true } }),
        db.collection("users").updateMany({ tenantId }, { $set: { onboardingComplete: true } }),
      ]);
      res.writeHead(tenantResult.matchedCount ? 200 : 404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: tenantResult.matchedCount > 0, usersUpdated: userResult.modifiedCount }));
      return;
    }
    if (req.method === "POST" && url.pathname === "/oidc/identity") {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const data = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      Object.assign(identityState, data);
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true, identityState }));
      return;
    }
    if (req.method === "POST" && url.pathname === "/db/reset") {
      await mongoose.connection.dropDatabase();
      smtp.messages.length = 0;
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
      return;
    }
    if (req.method === "POST" && url.pathname === "/seed-user") {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const data = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      const db = mongoose.connection.db;
      const now = new Date();
      const tenantId = new mongoose.Types.ObjectId();
      const userId = new mongoose.Types.ObjectId();
      const email = String(data.email).trim().toLowerCase();
      const passwordHash = await bcrypt.hash(String(data.password || "StrongPassword1!"), 10);

      await db.collection("tenants").insertOne({
        _id: tenantId,
        name: data.companyName || "Seeded Corp",
        onboardingCompleted: !data.incomplete,
        ...(data.incomplete ? { invoiceNumberSetupCompleted: false } : {}),
        companyProfile: {
          name: data.companyName || "Seeded Corp",
          gstin: "07AABCS1429B1Z5",
          pan: "AABCS1429B",
          email,
          phone: "9811011223",
          logoFileId: "",
          signatureFileId: "",
          jurisdiction: "Delhi",
          highCourtCity: "Delhi",
          address: {
            line1: "Cargo Complex Road",
            line2: "",
            city: "New Delhi",
            state: data.stateName || "Delhi",
            stateCode: data.stateCode || "07",
            pincode: "110037",
          },
          invoicePrefix: "INV",
          financialYearStartMonth: 4,
          accentColor: "#7D2826",
          bankAccounts: [],
          defaultTerms: "",
          defaultNotes: "",
        },
        createdAt: now,
        updatedAt: now,
      });

      await db.collection("users").insertOne({
        _id: userId,
        tenantId,
        name: data.name || "Seeded Owner",
        email,
        passwordHash,
        googleId: `seed:${email}`,
        authProviders: ["google", "credentials"],
        role: data.role || "OWNER",
        isActive: true,
        onboardingComplete: !data.incomplete,
        sessionVersion: 0,
        createdAt: now,
        updatedAt: now,
      });

      res.writeHead(201, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true, tenantId: tenantId.toString(), userId: userId.toString() }));
      return;
    }
    if (req.method === "GET" && url.pathname === "/status") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true, appUrl: APP_URL, mongoUri }));
      return;
    }
    res.writeHead(404);
    res.end();
  });

  return {
    start: () => new Promise((resolve) => server.listen(CTRL_PORT, "127.0.0.1", resolve)),
    close: () => closeServer(server),
  };
}

async function waitForHealth() {
  for (let i = 0; i < 60; i += 1) {
    try {
      const res = await fetch(`${APP_URL}/api/health`);
      if (res.ok) return;
    } catch {
      void 0;
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`E2E server at ${APP_URL} did not become healthy`);
}

async function main() {
  const mongod = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  const mongoUri = mongod.getUri("invoice-e2e");
  await mongoose.connect(mongoUri);

  const identityState = {
    sub: "google-sub-default",
    email: "google.default@example.com",
    name: "Google Default User",
    email_verified: true,
  };

  const smtp = createSmtpCaptureServer();
  const oidc = createMockOidcServer(identityState);
  const ctrl = createControlServer({ smtp, identityState, mongoUri });
  await Promise.all([smtp.start(), oidc.start(), ctrl.start()]);

  const standaloneDir = path.join(ROOT, ".next", "standalone");
  const standaloneServer = path.join(standaloneDir, "server.js");
  if (!fs.existsSync(standaloneServer)) {
    throw new Error(`Standalone server missing: ${standaloneServer}`);
  }
  for (const assetDir of ["public", path.join(".next", "static")]) {
    const source = path.join(ROOT, assetDir);
    const destination = path.join(standaloneDir, assetDir);
    if (fs.existsSync(source)) {
      fs.cpSync(source, destination, { recursive: true, force: true });
    }
  }

  const serverProc = spawn(process.execPath, [standaloneServer], {
    cwd: ROOT,
    stdio: ["ignore", "pipe", "pipe"],
    env: {
      ...process.env,
      NODE_ENV: "production",
      PORT: String(APP_PORT),
      HOSTNAME: "127.0.0.1",
      MONGODB_URI: mongoUri,
      AUTH_SECRET: "e2e-isolated-test-secret-0123456789abcdef0123456789",
      AUTH_URL: APP_URL,
      AUTH_TRUST_HOST: "true",
      NEXT_PUBLIC_APP_URL: APP_URL,
      AUTH_GOOGLE_ID: "mock-google-client",
      AUTH_GOOGLE_SECRET: "mock-google-secret",
      AUTH_GOOGLE_MOCK_ISSUER: OIDC_URL,
      E2E_ALLOW_MOCK_OIDC: "1",
      AUTH_GOOGLE_ONLY: "true",
      APPROVED_OWNER_EMAILS: "google-onboarding-chromium@gmail.com,google-onboarding-firefox@gmail.com,google-onboarding-webkit@gmail.com",
      DEPLOYMENT_MODE: "PUBLIC",
      GOOGLE_DRIVE_CLIENT_ID: "",
      GOOGLE_DRIVE_CLIENT_SECRET: "",
      GOOGLE_DRIVE_REDIRECT_URI: "",
      GOOGLE_DRIVE_TOKEN_ENCRYPTION_KEY: "",
      DRIVE_PDF_WORKER_SECRET: "",
      NETLIFY: "true",
      SMTP_HOST: "127.0.0.1",
      SMTP_PORT: String(SMTP_PORT),
      SMTP_USER: "test",
      SMTP_PASS: "test",
      EMAIL_FROM: "Invoice Studio <noreply@test.local>",
    },
  });

  serverProc.stderr?.on("data", (chunk) => {
    const text = chunk.toString().trim();
    if (text) process.stderr.write(`[e2e-next-err] ${text}\n`);
  });

  let shuttingDown = false;
  async function shutdown() {
    if (shuttingDown) return;
    shuttingDown = true;
    try {
      serverProc.kill("SIGTERM");
    } catch {
      void 0;
    }
    await Promise.allSettled([ctrl.close(), oidc.close(), smtp.close(), mongoose.disconnect()]);
    await mongod.stop();
    process.exit(0);
  }

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);

  await waitForHealth();
  process.stdout.write(`E2E server ready on ${APP_URL} (MongoMemoryServer + Mock OIDC + Mock SMTP)\n`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
