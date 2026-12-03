import { unstable_cache } from "next/cache";

/**
 * Wrap Next.js unstable_cache with a fallback when called outside a Next.js
 * request runtime (for example unit tests or standalone TSX CLI audit scripts).
 */
export async function cachedQuery<T>(
  keyParts: string[],
  tags: string[],
  revalidateSeconds: number,
  loader: () => Promise<T>,
): Promise<T> {
  try {
    const cachedFn = unstable_cache(loader, keyParts, {
      tags,
      revalidate: revalidateSeconds,
    });
    return await cachedFn();
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message.includes("incrementalCache") || message.includes("unstable_cache")) {
      return loader();
    }
    throw error;
  }
}
