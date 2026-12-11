import { createRequire } from "node:module";
import path from "node:path";

const load = createRequire(import.meta.url);

async function startStandalone() {
  const root = path.resolve(process.argv[2] ?? ".");
  process.env.NODE_ENV = "production";
  process.env.NEXT_PHASE = "phase-production-server";

  // Next.js loads instrumentation lazily in production. Validate before listening.
  const { register } = load(path.join(root, ".next/server/instrumentation.js"));
  await register();
  load(path.join(root, "server.js"));
}

startStandalone().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
