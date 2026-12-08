import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

// Liveness check for the hosting platform. No database or AI calls.
export function GET() {
  return NextResponse.json({ ok: true });
}
