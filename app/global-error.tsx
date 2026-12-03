"use client";

export default function GlobalErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body className="flex min-h-screen items-center justify-center bg-[#EFE8D8] px-4 py-12 font-sans text-[#1C1917]">
        <div className="w-full max-w-md rounded-[22px] border border-[#E2D9C6] bg-[#FAF7F0] p-8 text-center space-y-4">
          <p className="text-xs font-semibold uppercase tracking-widest text-[#9F2D27]">500</p>
          <h1 className="text-2xl font-semibold text-[#1C1917]">Application error</h1>
          <p className="text-sm leading-relaxed text-[#6E675F]">
            Invoice Studio encountered an unrecoverable error. Please reload or return to the sign-in
            page.
          </p>
          {error.digest && (
            <p className="text-xs text-[#6E675F]">Reference: {error.digest}</p>
          )}
          <button
            type="button"
            onClick={reset}
            className="inline-flex h-10 items-center justify-center rounded-full bg-[#7D2826] px-5 text-sm font-medium text-[#FAF7F0]"
          >
            Reload application
          </button>
        </div>
      </body>
    </html>
  );
}
