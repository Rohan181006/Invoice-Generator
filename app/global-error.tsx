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
      <body className="flex min-h-screen items-center justify-center bg-[#F7F5F7] px-4 py-12 font-sans text-[#251F32]">
        <div className="w-full max-w-md space-y-4 rounded-[12px] border border-[#DED7E2] bg-white p-8 text-center">
          <p className="text-xs font-semibold uppercase tracking-widest text-[#8E0D3C]">500</p>
          <h1 className="text-2xl font-semibold text-[#251F32]">Application error</h1>
          <p className="text-sm leading-relaxed text-[#625A6B]">
            Invoice Studio encountered an unrecoverable error. Please reload or return to the sign-in
            page.
          </p>
          {error.digest && (
            <p className="text-xs text-[#625A6B]">Reference: {error.digest}</p>
          )}
          <button
            type="button"
            onClick={reset}
            className="inline-flex h-10 items-center justify-center rounded-[8px] bg-[#8E0D3C] px-5 text-sm font-medium text-white"
          >
            Reload application
          </button>
        </div>
      </body>
    </html>
  );
}
