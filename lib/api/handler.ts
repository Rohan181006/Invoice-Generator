import { NextResponse } from "next/server";
import { AppError } from "@/lib/errors";

export function apiError(error: unknown, logMessage: string) {
  if (error instanceof AppError) {
    return NextResponse.json({ error: error.message }, { status: error.statusCode });
  }
  console.error(logMessage, error);
  return NextResponse.json({ error: "Internal server error" }, { status: 500 });
}

export function validationIssues(error: {
  issues: readonly { path: readonly PropertyKey[]; message: string }[];
}) {
  return {
    error: "Please check the highlighted fields",
    issues: error.issues.map((issue) => ({
      path: issue.path.map((part) => String(part)).join("."),
      message: issue.message,
    })),
  };
}
