import { NextResponse } from "next/server";
import { AppError } from "@/lib/errors";

export function driveApiError(error: unknown, logMessage: string) {
  if (error instanceof AppError) {
    return NextResponse.json({ error: error.message }, { status: error.statusCode });
  }
  const errorName =
    error instanceof Error && error.name ? error.name : "UnknownError";
  console.error(logMessage, { errorName });
  return NextResponse.json({ error: "Google Drive request failed" }, { status: 500 });
}
