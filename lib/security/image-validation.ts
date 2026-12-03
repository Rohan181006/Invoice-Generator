import { ValidationError } from "@/lib/errors";

type ImageKind = "PNG" | "JPEG" | "WEBP";

function matches(buffer: Buffer, bytes: number[]): boolean {
  return bytes.every((byte, index) => buffer[index] === byte);
}

function detectKind(buffer: Buffer): ImageKind | undefined {
  if (matches(buffer, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return "PNG";
  }
  if (matches(buffer, [0xff, 0xd8, 0xff])) {
    return "JPEG";
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "WEBP";
  }
  return undefined;
}

export function assertAllowedImage(buffer: Buffer, contentType: string): void {
  const expected: Record<ImageKind, string> = {
    PNG: "image/png",
    JPEG: "image/jpeg",
    WEBP: "image/webp",
  };
  const actual = detectKind(buffer);
  if (!actual || expected[actual] !== contentType) {
    throw new ValidationError("Uploaded file must be a valid PNG, JPG or WEBP image");
  }
}
