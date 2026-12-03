export type TimingMetric = {
  name: string;
  durationMs: number;
  description?: string;
};

export class ServerTimingCollector {
  private readonly metrics: TimingMetric[] = [];

  record(name: string, durationMs: number, description?: string): void {
    this.metrics.push({
      name: name.replace(/[^a-zA-Z0-9_-]/g, "_"),
      durationMs: Number(durationMs.toFixed(2)),
      description,
    });
  }

  async measure<T>(name: string, fn: () => Promise<T>, description?: string): Promise<T> {
    const start = performance.now();
    try {
      return await fn();
    } finally {
      const durationMs = performance.now() - start;
      this.record(name, durationMs, description);
      if (process.env.PERF_LOG === "1") {
        console.info(
          `[perf] ${name}${description ? ` (${description})` : ""}: ${durationMs.toFixed(1)}ms`,
        );
      }
    }
  }

  toHeaderValue(): string {
    return this.metrics
      .map((m) =>
        m.description
          ? `${m.name};dur=${m.durationMs};desc="${m.description.replace(/"/g, "'")}"`
          : `${m.name};dur=${m.durationMs}`,
      )
      .join(", ");
  }
}

export async function measureStep<T>(
  label: string,
  fn: () => Promise<T>,
  meta?: () => string,
): Promise<{ result: T; durationMs: number }> {
  const start = performance.now();
  const result = await fn();
  const durationMs = performance.now() - start;
  if (process.env.PERF_LOG === "1") {
    const extra = meta ? ` ${meta()}` : "";
    console.info(`[perf] ${label}: ${durationMs.toFixed(1)}ms${extra}`);
  }
  return { result, durationMs };
}
