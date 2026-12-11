export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    if (process.env.NEXT_PHASE !== "phase-production-build") {
      try {
        const { validateServerEnv } = await import("@/lib/env");
        validateServerEnv();
      } catch (error) {
        if (process.env.NODE_ENV === "production" || process.env.STRICT_STARTUP_ENV === "1") {
          throw error;
        }
        const msg = error instanceof Error ? error.message : String(error);
        console.error("[startup:env]", msg);
      }
    }
    try {
      const { warmDatabase } = await import("@/lib/db/mongoose");
      await warmDatabase();
    } catch {
      // Non-fatal startup warm; requests will retry connectToDatabase()
    }
  }
}

