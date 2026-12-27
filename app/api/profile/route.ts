import { NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/src/db";
import { users } from "@/src/db/schema";
import { generateMcpToken, hashMcpToken } from "@/lib/auth/crypto";
import { getSessionUserId } from "@/lib/auth/session";
import { normalizeAllergens } from "@/lib/guardrails";

const UpdateProfileSchema = z.object({
  name: z.string().min(1).max(80).optional(),
  address: z.string().min(3).max(200).optional(),
  city: z
    .enum(["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"])
    .optional(),
  diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]).optional(),
  allergens: z.array(z.string()).optional(),
  budget: z.number().int().positive().nullable().optional(),
  regenerateMcpToken: z.boolean().optional(),
});

export async function GET() {
  const userId = await getSessionUserId();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const [user] = await db
    .select({
      id: users.id,
      email: users.email,
      name: users.name,
      address: users.address,
      city: users.city,
      diet: users.diet,
      allergens: users.allergens,
      budget: users.budget,
    })
    .from(users)
    .where(eq(users.id, userId));

  if (!user) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }
  return NextResponse.json({ user });
}

export async function PATCH(req: Request) {
  const userId = await getSessionUserId();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const parsed = UpdateProfileSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid profile update", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const updates: Record<string, unknown> = {};
    if (parsed.data.name !== undefined) updates.name = parsed.data.name.trim();
    if (parsed.data.address !== undefined)
      updates.address = parsed.data.address.trim();
    if (parsed.data.city !== undefined) updates.city = parsed.data.city;
    if (parsed.data.diet !== undefined) updates.diet = parsed.data.diet;
    if (parsed.data.allergens !== undefined)
      updates.allergens = normalizeAllergens(parsed.data.allergens);
    if (parsed.data.budget !== undefined) updates.budget = parsed.data.budget;

    let rawMcpToken: string | undefined;
    if (parsed.data.regenerateMcpToken) {
      rawMcpToken = generateMcpToken();
      updates.mcpTokenHash = hashMcpToken(rawMcpToken);
    }

    const [updated] = await db
      .update(users)
      .set(updates)
      .where(eq(users.id, userId))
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

    return NextResponse.json({ user: updated, mcpToken: rawMcpToken });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Update failed" },
      { status: 500 }
    );
  }
}
