export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    if (process.env.NEXT_PHASE !== "phase-production-build") {
      const { validateServerEnv } = await import("@/lib/env");
      validateServerEnv();
    }
    try {
      const { warmDatabase } = await import("@/lib/db/mongoose");
      await warmDatabase();
    } catch {
      // Non-fatal startup warm; requests will retry connectToDatabase()
    }
  }
}

