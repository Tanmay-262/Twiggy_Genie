import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/src/db";
import { users } from "@/src/db/schema";
import {
  generateMcpToken,
  hashMcpToken,
  hashPassword,
} from "@/lib/auth/crypto";
import { normalizeAllergens } from "@/lib/guardrails";

const EvalTokenSchema = z.object({
  diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]),
  allergens: z.array(z.string()).default([]),
  city: z.enum([
    "Bengaluru",
    "Mumbai",
    "Delhi",
    "Hyderabad",
    "Chennai",
    "Pune",
  ]),
  budget: z.number().int().positive().nullable().optional(),
});

// Generous sliding-window rate limit: 120 requests per minute per IP
const WINDOW_MS = 60_000;
const MAX_REQUESTS_PER_WINDOW = 120;
const ipHits = new Map<string, number[]>();

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const timestamps = (ipHits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  if (timestamps.length >= MAX_REQUESTS_PER_WINDOW) {
    ipHits.set(ip, timestamps);
    return true;
  }
  timestamps.push(now);
  ipHits.set(ip, timestamps);
  return false;
}

export async function POST(req: Request) {
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  if (isRateLimited(ip)) {
    return NextResponse.json(
      { error: "Rate limit exceeded. Try again shortly." },
      { status: 429 }
    );
  }

  try {
    const body = await req.json();
    const parsed = EvalTokenSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid eval profile", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const rawToken = generateMcpToken();
    const suffix = crypto.randomBytes(8).toString("hex");
    const [created] = await db
      .insert(users)
      .values({
        email: `eval-${suffix}@twiggy.local`,
        passwordHash: hashPassword(crypto.randomBytes(16).toString("hex")),
        name: `Eval User ${suffix.slice(0, 6)}`,
        address: `100 MG Road, ${parsed.data.city}`,
        city: parsed.data.city,
        diet: parsed.data.diet,
        allergens: normalizeAllergens(parsed.data.allergens),
        budget: parsed.data.budget ?? null,
        mcpTokenHash: hashMcpToken(rawToken),
      })
      .returning({ id: users.id });

    return NextResponse.json({ token: rawToken, userId: created.id });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to issue token" },
      { status: 500 }
    );
  }
}
