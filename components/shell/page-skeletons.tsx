export function DashboardSkeleton() {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-2">
          <div className="h-7 w-40 animate-pulse rounded-md bg-panel" />
          <div className="h-4 w-72 animate-pulse rounded-md bg-panel/70" />
        </div>
        <div className="h-10 w-32 animate-pulse rounded-[8px] bg-panel" />
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-32 animate-pulse rounded-[12px] border border-border bg-card p-5" />
        ))}
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="h-28 animate-pulse rounded-[12px] border border-border bg-card p-5" />
        ))}
      </div>
      <div className="h-64 animate-pulse rounded-[12px] border border-border bg-card" />
    </div>
  );
}

export function TablePageSkeleton() {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-2">
          <div className="h-7 w-36 animate-pulse rounded-md bg-panel" />
          <div className="h-4 w-64 animate-pulse rounded-md bg-panel/70" />
        </div>
        <div className="h-10 w-32 animate-pulse rounded-[8px] bg-panel" />
      </div>
      <div className="h-28 animate-pulse rounded-[12px] border border-border bg-card p-5" />
      <div className="h-80 animate-pulse rounded-[12px] border border-border bg-card" />
    </div>
  );
}

export function FormPageSkeleton() {
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <div className="h-7 w-44 animate-pulse rounded-md bg-panel" />
        <div className="h-4 w-72 animate-pulse rounded-md bg-panel/70" />
      </div>
      <div className="grid gap-6 xl:grid-cols-[1.15fr_0.85fr]">
        <div className="space-y-4">
          <div className="h-48 animate-pulse rounded-[12px] border border-border bg-card" />
          <div className="h-64 animate-pulse rounded-[12px] border border-border bg-card" />
        </div>
        <div className="h-[520px] animate-pulse rounded-[12px] border border-border bg-card" />
      </div>
    </div>
  );
}
