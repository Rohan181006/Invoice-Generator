import { ValidationError } from "@/lib/errors";

export async function readJsonBody<T = unknown>(
  request: Request,
  maxBytes = 256 * 1024,
  emptyValue?: T,
): Promise<T> {
  const declaredLength = Number.parseInt(request.headers.get("content-length") ?? "", 10);
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    throw new ValidationError("Request body is too large");
  }

  const text = await request.text();
  if (Buffer.byteLength(text, "utf8") > maxBytes) {
    throw new ValidationError("Request body is too large");
  }
  if (emptyValue !== undefined && text.length === 0) return emptyValue;

  try {
    return JSON.parse(text) as T;
  } catch {
    throw new ValidationError("Invalid JSON body");
  }
}
