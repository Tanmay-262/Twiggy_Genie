import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/src/db";

export async function GET() {
  try {
    await db.execute(sql`SELECT 1`);
    return NextResponse.json({ ok: true, db: "connected" });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "db error" },
      { status: 500 }
    );
  }
}
