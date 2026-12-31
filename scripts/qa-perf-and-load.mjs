import { execSync, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import autocannon from "autocannon";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { chromium } from "playwright";

const ROOT = process.cwd();
const PORT = 3399;
const BASE_URL = `http://localhost:${PORT}`;

async function waitForHealth() {
  for (let i = 0; i < 60; i += 1) {
    try {
      const res = await fetch(`${BASE_URL}/api/health`);
      if (res.ok) return;
    } catch {
      void 0;
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("Perf server failed to start");
}

function getProcessSnapshot() {
  try {
    if (process.platform === "win32") {
      const out = execSync(
        'powershell -NoProfile -Command "Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,Name,WorkingSetSize | ConvertTo-Json -Compress"',
        { encoding: "utf8", maxBuffer: 10 * 1024 * 1024 },
      );
      return JSON.parse(out);
    }
  } catch {
    return [];
  }
  return [];
}

function runAutocannon(opts) {
  return new Promise((resolve, reject) => {
    const instance = autocannon(opts, (err, result) => {
      if (err) reject(err);
      else resolve(result);
    });
    autocannon.track(instance, { renderProgressBar: false, renderResultsTable: false });
  });
}

async function measurePageVitals(page, route) {
  await page.addInitScript(() => {
    window.__qaVitals = { lcp: 0, cls: 0 };
    try {
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          window.__qaVitals.lcp = Math.max(window.__qaVitals.lcp, entry.startTime);
        }
      }).observe({ type: "largest-contentful-paint", buffered: true });
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (!entry.hadRecentInput) {
            window.__qaVitals.cls += entry.value;
          }
        }
      }).observe({ type: "layout-shift", buffered: true });
    } catch {
      void 0;
    }
  });

  await page.goto(`${BASE_URL}${route}`, { waitUntil: "networkidle" });
  await page.waitForTimeout(300);

  const navAndVitals = await page.evaluate(() => {
    const nav = performance.getEntriesByType("navigation")[0];
    return {
      ttfbMs: nav ? Math.round(nav.responseStart - nav.requestStart) : 0,
      domReadyMs: nav ? Math.round(nav.domContentLoadedEventEnd - nav.fetchStart) : 0,
      lcpMs: Math.round(window.__qaVitals?.lcp || 0),
      cls: Number((window.__qaVitals?.cls || 0).toFixed(4)),
      resourceCount: performance.getEntriesByType("resource").length,
      slowestResources: performance
        .getEntriesByType("resource")
        .map((entry) => ({
          path: new URL(entry.name).pathname,
          durationMs: Math.round(entry.duration),
        }))
        .sort((a, b) => b.durationMs - a.durationMs)
        .slice(0, 5),
    };
  });

  // Approximate INP via clicking an interactive control if present
  const t0 = performance.now();
  const btn = page.locator("button, a[href]").first();
  if (await btn.isVisible().catch(() => false)) {
    await btn.hover();
  }
  const interactionMs = Math.round(performance.now() - t0);

  return { route, ...navAndVitals, interactionMs };
}

async function main() {
  const mongod = await MongoMemoryServer.create();
  const mongoUri = mongod.getUri("invoice-perf");
  await mongoose.connect(mongoUri);
  const db = mongoose.connection.db;

  // Seed tenant, owner, recipient, and 5,000 invoices directly in memory Mongo
  const tenantId = new mongoose.Types.ObjectId();
  const userId = new mongoose.Types.ObjectId();
  const recipientId = new mongoose.Types.ObjectId();
  const now = new Date();
  const email = "perf.owner@example.com";
  const password = "PerfStrongPassword1!";
  const passwordHash = await bcrypt.hash(password, 10);

  await db.collection("tenants").insertOne({
    _id: tenantId,
    name: "Perf Freight Ltd",
    onboardingCompleted: true,
    highCourtCity: "Delhi",
    companyProfile: {
      name: "Perf Freight Ltd",
      gstin: "07AABCS1429B1Z5",
      pan: "AABCS1429B",
      email,
      phone: "9811011223",
      logoFileId: "",
      signatureFileId: "",
      jurisdiction: "Delhi",
      highCourtCity: "Delhi",
      address: {
        line1: "Cargo Road",
        line2: "",
        city: "New Delhi",
        state: "Delhi",
        stateCode: "07",
        pincode: "110037",
      },
      invoicePrefix: "INV",
      financialYearStartMonth: 4,
      accentColor: "#7D2826",
      bankAccounts: [
        {
          bankName: "HDFC",
          branch: "IGI",
          accountNumber: "1234567890",
          ifsc: "HDFC0000123",
          isDefault: true,
        },
      ],
      defaultTerms: "",
      defaultNotes: "",
    },
    createdAt: now,
    updatedAt: now,
  });

  await db.collection("users").insertOne({
    _id: userId,
    tenantId,
    name: "Perf Owner",
    email,
    passwordHash,
    authProviders: ["credentials"],
    role: "OWNER",
    isActive: true,
    onboardingComplete: true,
    sessionVersion: 0,
    createdAt: now,
    updatedAt: now,
  });

  await db.collection("recipients").insertOne({
    _id: recipientId,
    tenantId,
    name: "Perf Client Exports",
    gstin: "07AABCA1234F1Z5",
    email: "client@perf.example.com",
    phone: "9811000000",
    address: {
      line1: "1 Port Road",
      line2: "",
      city: "New Delhi",
      state: "Delhi",
      stateCode: "07",
      pincode: "110001",
    },
    createdAt: now,
    updatedAt: now,
  });

  // Insert 5,000 invoices (4,998 FINAL + 1 DRAFT for uncached PDF stress test + 1 FINAL target)
  const batchSize = 1000;
  let draftInvoiceId = "";
  let finalInvoiceId = "";

  for (let b = 0; b < 5; b += 1) {
    const docs = [];
    for (let j = 0; j < batchSize; j += 1) {
      const idx = b * batchSize + j + 1;
      const isDraft = idx === 5000;
      const _id = new mongoose.Types.ObjectId();
      if (isDraft) draftInvoiceId = _id.toString();
      if (idx === 4999) finalInvoiceId = _id.toString();
      docs.push({
        _id,
        tenantId,
        recipientId,
        invoiceNumber: `INV/2026-27/${String(idx).padStart(4, "0")}`,
        invoiceDate: new Date(now.getTime() - (idx % 90) * 86_400_000),
        placeOfSupplyStateCode: "07",
        gstType: "INTRA",
        gstTypeOverridden: false,
        status: isDraft ? "DRAFT" : "FINAL",
        ...(!isDraft ? { snapshotVersion: 1 } : {}),
        paymentStatus: idx % 3 === 0 ? "PAID" : idx % 3 === 1 ? "PARTIAL" : "UNPAID",
        isDeleted: false,
        shipper: "Perf Shipper",
        issuerBillNumber: `BILL-${idx}`,
        recipientName: idx % 10 === 0 ? "Priority Client Exports" : "Perf Client Exports",
        recipientGstin: "07AABCA1234F1Z5",
        issuerSnapshot: {
          name: "Perf Freight Ltd",
          gstin: "07AABCS1429B1Z5",
          pan: "AABCS1429B",
          highCourtCity: "Delhi",
          email,
          phone: "9811011223",
          address: {
            line1: "Cargo Road",
            line2: "",
            city: "New Delhi",
            state: "Delhi",
            stateCode: "07",
            pincode: "110037",
          },
          accentColor: "#7D2826",
        },
        recipientSnapshot: {
          name: "Perf Client Exports",
          gstin: "07AABCA1234F1Z5",
          email: "client@perf.example.com",
          phone: "9811000000",
          address: {
            line1: "1 Port Road",
            line2: "",
            city: "New Delhi",
            state: "Delhi",
            stateCode: "07",
            pincode: "110001",
          },
        },
        shipmentRows: [],
        particulars: [
          {
            _id: new mongoose.Types.ObjectId(),
            description: "Clearance Charges",
            sacCode: "996713",
            taxType: "TAXABLE",
            nonTaxableAmount: 0,
            taxableAmount: 360000,
            cgstRate: 900,
            sgstRate: 900,
            igstRate: 0,
            cgstAmount: 32400,
            sgstAmount: 32400,
            igstAmount: 0,
            lineTotal: 424800,
          },
        ],
        totals: {
          totalNonTaxable: 0,
          totalTaxable: 360000,
          totalCGST: 32400,
          totalSGST: 32400,
          totalIGST: 0,
          grandTotal: 424800,
          advancePaid: 0,
          balanceDue: idx % 3 === 0 ? 0 : 424800,
          amountInWords: "Rupees Four Thousand Two Hundred Forty Eight Only",
        },
        payments: [],
        signatureEnabled: false,
        createdBy: userId,
        createdAt: new Date(now.getTime() - idx * 1000),
        updatedAt: new Date(now.getTime() - idx * 1000),
      });
    }
    await db.collection("invoices").insertMany(docs);
  }

  // Ensure indexes exist matching InvoiceModel
  await db.collection("invoices").createIndex({ tenantId: 1, invoiceNumber: 1 }, { unique: true });
  await db.collection("invoices").createIndex({ tenantId: 1, updatedAt: -1 });
  await db.collection("invoices").createIndex({ tenantId: 1, isDeleted: 1, updatedAt: -1 });
  await db.collection("invoices").createIndex({ tenantId: 1, recipientId: 1, createdAt: -1 });
  await db.collection("invoices").createIndex({ tenantId: 1, status: 1 });
  await db.collection("invoices").createIndex({ tenantId: 1, invoiceDate: 1 });
  const paymentInvoiceFilter = {
    tenantId,
    recipientId,
    status: "FINAL",
    isDeleted: false,
  };
  const paymentInvoiceSort = { invoiceDate: 1, invoiceNumber: 1, _id: 1 };
  const paymentQueryBeforeIndex = await db
    .collection("invoices")
    .find(paymentInvoiceFilter)
    .sort(paymentInvoiceSort)
    .explain("executionStats");
  await db.collection("invoices").createIndex({
    tenantId: 1,
    recipientId: 1,
    status: 1,
    isDeleted: 1,
    invoiceDate: 1,
    invoiceNumber: 1,
    _id: 1,
  });
  const paymentQueryAfterIndex = await db
    .collection("invoices")
    .find(paymentInvoiceFilter)
    .sort(paymentInvoiceSort)
    .explain("executionStats");

  await mongoose.disconnect();

  const cmdArgs = [
    path.join(ROOT, "node_modules", "next", "dist", "bin", "next"),
    "start",
    "-p",
    String(PORT),
  ];

  const serverProc = spawn(process.execPath, cmdArgs, {
    cwd: ROOT,
    stdio: ["ignore", "pipe", "pipe"],
    env: {
      ...process.env,
      NODE_ENV: "production",
      PORT: String(PORT),
      HOSTNAME: "127.0.0.1",
      MONGODB_URI: mongoUri,
      AUTH_SECRET: "perf-isolated-test-secret-0123456789abcdef0123456789",
      AUTH_URL: BASE_URL,
      AUTH_TRUST_HOST: "true",
      NEXT_PUBLIC_APP_URL: BASE_URL,
    },
  });

  try {
    await waitForHealth();

    const browser = await chromium.launch({ headless: true });
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();

    const vitalsHome = await measurePageVitals(page, "/");
    // Sign in to obtain session cookie
    await page.goto(`${BASE_URL}/sign-in`, { waitUntil: "networkidle" });
    const vitalsSignIn = await measurePageVitals(page, "/sign-in");
    await page.getByLabel("Email").fill(email);
    await page.locator('input[type="password"]').fill(password);
    await page.getByRole("button", { name: /Sign in/i }).click();
    await page.waitForURL((u) => u.pathname === "/dashboard", { timeout: 20000 });

    const vitalsDashboard = await measurePageVitals(page, "/dashboard");
    const vitalsInvoices = await measurePageVitals(page, "/invoices");
    const vitalsNewInvoice = await measurePageVitals(page, "/invoices/new");
    const vitalsPayments = await measurePageVitals(page, "/payments");
    const vitalsHomeWarm = await measurePageVitals(page, "/");

    const cookies = await ctx.cookies();
    const cookieHeader = cookies.map((c) => `${c.name}=${c.value}`).join("; ");

    // Measure 5,000-invoice latency for list, search, and dashboard
    async function timeFetch(label, p) {
      const samples = [];
      let status = 0;
      for (let sample = 0; sample < 3; sample += 1) {
        const t0 = performance.now();
        const res = await fetch(`${BASE_URL}${p}`, {
          headers: { Cookie: cookieHeader, Origin: BASE_URL },
        });
        status = res.status;
        await res.arrayBuffer();
        samples.push(Math.round(performance.now() - t0));
      }
      const sorted = [...samples].sort((a, b) => a - b);
      return { label, status, medianMs: sorted[1], samplesMs: samples };
    }

    const queryTimings = [
      await timeFetch("GET /api/invoices (5k seeded, page 1)", "/api/invoices?page=1&pageSize=20"),
      await timeFetch("GET /api/invoices?search=INV/2026-27/499", "/api/invoices?search=INV/2026-27/499&page=1&pageSize=20"),
      await timeFetch("GET /api/invoices?search=Priority", "/api/invoices?search=Priority&page=1&pageSize=20"),
      await timeFetch("GET /api/payments/overview", "/api/payments/overview"),
      await timeFetch(
        "GET /api/payments (recipient workspace)",
        `/api/payments?recipientId=${recipientId.toString()}`,
      ),
      await timeFetch("GET /dashboard (5k seeded)", "/dashboard"),
    ];

    // Prime the finalized PDF, then verify the cache before concurrent load.
    const pdfCacheWarm = [];
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const response = await fetch(`${BASE_URL}/api/invoices/${finalInvoiceId}/pdf`, {
        headers: { Cookie: cookieHeader, Origin: BASE_URL },
      });
      const body = await response.text();
      pdfCacheWarm.push({
        status: response.status,
        cache: response.headers.get("x-pdf-cache"),
        body: response.status === 200 ? undefined : body.slice(0, 300),
      });
      if (attempt === 1 && (response.status !== 200 || response.headers.get("x-pdf-cache") !== "HIT")) {
        throw new Error("Finalized PDF cache did not return a successful HIT after warmup");
      }
    }
    if (process.env.PERF_PDF_PROBE_ONLY === "true") {
      const draftResponse = await fetch(`${BASE_URL}/api/invoices/${draftInvoiceId}/pdf`, {
        headers: { Cookie: cookieHeader, Origin: BASE_URL },
      });
      const draftBody = await draftResponse.text();
      console.log(
        JSON.stringify(
          {
            pdfCacheWarm,
            draftPdf: {
              status: draftResponse.status,
              cache: draftResponse.headers.get("x-pdf-cache"),
              body: draftResponse.status === 200 ? undefined : draftBody.slice(0, 300),
            },
          },
          null,
          2,
        ),
      );
      await browser.close();
      return;
    }

    // Autocannon 50 concurrent connections on List endpoint (10s)
    const listLoad = await runAutocannon({
      url: `${BASE_URL}/api/invoices?page=1&pageSize=20`,
      connections: 50,
      duration: 10,
      headers: { Cookie: cookieHeader, Origin: BASE_URL },
    });

    // Autocannon 50 concurrent connections on Cached PDF endpoint (10s)
    const pdfLoad = await runAutocannon({
      url: `${BASE_URL}/api/invoices/${finalInvoiceId}/pdf`,
      connections: 50,
      duration: 10,
      headers: { Cookie: cookieHeader, Origin: BASE_URL },
    });

    // 100 real uncached PDF generations (4 concurrent x 25 batches) + RSS & Chromium zombie check
    const procsBefore = getProcessSnapshot();
    const rssBeforeMb = Number(
      ((procsBefore.find((p) => p.ProcessId === serverProc.pid)?.WorkingSetSize || 0) / (1024 * 1024)).toFixed(1),
    );
    const chromeBefore = procsBefore.filter((p) =>
      String(p.Name || "").toLowerCase().includes("chrome"),
    ).length;

    const pdf100Start = performance.now();
    let pdf100Ok = 0;
    let pdf100Fail = 0;
    const pdf100Statuses = {};
    const pdf100FailureSamples = [];
    for (let batch = 0; batch < 25; batch += 1) {
      const results = await Promise.all(
        Array.from({ length: 4 }, async () => {
          const r = await fetch(`${BASE_URL}/api/invoices/${draftInvoiceId}/pdf`, {
            headers: { Cookie: cookieHeader, Origin: BASE_URL },
          });
          const body = await r.text();
          return { status: r.status, body };
        }),
      );
      for (const result of results) {
        pdf100Statuses[result.status] = (pdf100Statuses[result.status] ?? 0) + 1;
        if (result.status === 200) pdf100Ok += 1;
        else {
          pdf100Fail += 1;
          if (pdf100FailureSamples.length < 3) {
            pdf100FailureSamples.push({
              status: result.status,
              body: result.body.slice(0, 300),
            });
          }
        }
      }
    }
    const pdf100TotalMs = Math.round(performance.now() - pdf100Start);

    await new Promise((r) => setTimeout(r, 1500));
    const procsAfter = getProcessSnapshot();
    const rssAfterMb = Number(
      ((procsAfter.find((p) => p.ProcessId === serverProc.pid)?.WorkingSetSize || 0) / (1024 * 1024)).toFixed(1),
    );
    const chromeAfter = procsAfter.filter((p) =>
      String(p.Name || "").toLowerCase().includes("chrome"),
    ).length;

    const report = {
      environment: {
        node: process.version,
        platform: process.platform,
        browser: "Playwright Chromium",
        database: "MongoMemoryServer; 5,000 seeded invoices",
        viewport: "1440x900",
      },
      paymentInvoiceQueryPlan: {
        beforeIndex: {
          executionTimeMs: paymentQueryBeforeIndex.executionStats.executionTimeMillis,
          documentsExamined: paymentQueryBeforeIndex.executionStats.totalDocsExamined,
          keysExamined: paymentQueryBeforeIndex.executionStats.totalKeysExamined,
          winningStage: paymentQueryBeforeIndex.queryPlanner.winningPlan,
        },
        afterIndex: {
          executionTimeMs: paymentQueryAfterIndex.executionStats.executionTimeMillis,
          documentsExamined: paymentQueryAfterIndex.executionStats.totalDocsExamined,
          keysExamined: paymentQueryAfterIndex.executionStats.totalKeysExamined,
          winningStage: paymentQueryAfterIndex.queryPlanner.winningPlan,
        },
      },
      vitals: [
        vitalsHome,
        vitalsSignIn,
        vitalsDashboard,
        vitalsInvoices,
        vitalsNewInvoice,
        vitalsPayments,
        vitalsHomeWarm,
      ],
      seeded5kQueries: queryTimings,
      pdfCacheWarm,
      load50ConcurrentList: {
        requestsTotal: listLoad.requests.total,
        rpsAvg: listLoad.requests.average,
        p50Ms: listLoad.latency.p50,
        p90Ms: listLoad.latency.p90,
        p97_5Ms: listLoad.latency.p97_5,
        p99Ms: listLoad.latency.p99,
        maxMs: listLoad.latency.max,
        non2xx: listLoad.non2xx,
        errors: listLoad.errors,
      },
      load50ConcurrentPdfCached: {
        requestsTotal: pdfLoad.requests.total,
        rpsAvg: pdfLoad.requests.average,
        p50Ms: pdfLoad.latency.p50,
        p90Ms: pdfLoad.latency.p90,
        p97_5Ms: pdfLoad.latency.p97_5,
        p99Ms: pdfLoad.latency.p99,
        maxMs: pdfLoad.latency.max,
        non2xx: pdfLoad.non2xx,
        errors: pdfLoad.errors,
      },
      pdf100UncachedStress: {
        ok: pdf100Ok,
        failed: pdf100Fail,
        statuses: pdf100Statuses,
        failureSamples: pdf100FailureSamples,
        totalMs: pdf100TotalMs,
        serverRssBeforeMb: rssBeforeMb,
        serverRssAfterMb: rssAfterMb,
        rssDeltaMb: Number((rssAfterMb - rssBeforeMb).toFixed(1)),
        chromeProcessesBefore: chromeBefore,
        chromeProcessesAfter: chromeAfter,
      },
    };

    const outPath = path.join(ROOT, "test-results", "qa-perf-report.json");
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, JSON.stringify(report, null, 2));
    console.log(JSON.stringify(report, null, 2));

    await browser.close();
  } finally {
    try {
      serverProc.kill("SIGTERM");
    } catch {
      void 0;
    }
    await mongod.stop();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
