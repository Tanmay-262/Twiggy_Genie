import { NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/src/db";
import { users } from "@/src/db/schema";
import {
  generateMcpToken,
  hashMcpToken,
  hashPassword,
} from "@/lib/auth/crypto";
import { setSessionCookie } from "@/lib/auth/session";
import { normalizeAllergens } from "@/lib/guardrails";

const SignupSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
  name: z.string().min(1).max(80),
  address: z.string().min(3).max(200),
  city: z.enum(["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"]),
  diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]).default("veg"),
  allergens: z.array(z.string()).default([]),
  budget: z.number().int().positive().nullable().optional(),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = SignupSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid signup data", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const email = parsed.data.email.trim().toLowerCase();
    const [existing] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, email));

    if (existing) {
      return NextResponse.json(
        { error: "Email already registered" },
        { status: 409 }
      );
    }

    const rawMcpToken = generateMcpToken();
    const [created] = await db
      .insert(users)
      .values({
        email,
        passwordHash: hashPassword(parsed.data.password),
        name: parsed.data.name.trim(),
        address: parsed.data.address.trim(),
        city: parsed.data.city,
        diet: parsed.data.diet,
        allergens: normalizeAllergens(parsed.data.allergens),
        budget: parsed.data.budget ?? null,
        mcpTokenHash: hashMcpToken(rawMcpToken),
      })
      .returning({
        id: users.id,
        email: users.email,
        name: users.name,
        address: users.address,
        city: users.city,
        diet: users.diet,
        allergens: users.allergens,
        budget: users.budget,
      });

    await setSessionCookie(created.id);
    return NextResponse.json(
      { user: created, mcpToken: rawMcpToken },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Signup failed" },
      { status: 500 }
    );
  }
}
