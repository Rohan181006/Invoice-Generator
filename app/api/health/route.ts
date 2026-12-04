import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/db/mongoose";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await connectToDatabase();
    const ready = mongoose.connection.readyState === 1;
    return NextResponse.json(
      { ok: ready, db: ready ? "connected" : "connecting" },
      { status: ready ? 200 : 503 },
    );
  } catch (error) {
    // Log full details server-side, but never expose connection strings or
    // internal hostnames to unauthenticated health-check callers.
    console.error("Health check failed", error);
    return NextResponse.json({ ok: false, db: "disconnected" }, { status: 503 });
  }
}
