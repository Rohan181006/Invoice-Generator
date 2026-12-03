export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    try {
      const { warmDatabase } = await import("@/lib/db/mongoose");
      await warmDatabase();
    } catch {
      // Non-fatal startup warm; requests will retry connectToDatabase()
    }
  }
}

