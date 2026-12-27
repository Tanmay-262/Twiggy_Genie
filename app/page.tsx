import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { db } from "@/src/db";
import { orders, users } from "@/src/db/schema";
import { getSessionUserId } from "@/lib/auth/session";
import { GenieWorkspace } from "@/components/GenieWorkspace";

export default async function HomePage() {
  const userId = await getSessionUserId();
  if (!userId) {
    return (
      <main className="min-h-screen flex items-center justify-center p-8">
        <div className="max-w-md w-full rounded-xl border border-zinc-800 bg-zinc-900 p-6 text-center space-y-4">
          <h1 className="text-3xl font-bold tracking-tight">Twiggy Genie</h1>
          <p className="text-sm text-zinc-400">
            Sign up or log in to order safely with Twiggy Genie.
          </p>
          <Link
            href="/login"
            className="inline-block rounded-lg bg-emerald-600 hover:bg-emerald-500 px-4 py-2 text-sm font-medium"
          >
            Log In / Sign Up
          </Link>
        </div>
      </main>
    );
  }

  const [user] = await db
    .select({
      name: users.name,
      city: users.city,
      diet: users.diet,
      allergens: users.allergens,
      budget: users.budget,
    })
    .from(users)
    .where(eq(users.id, userId));

  const [latestOrder] = await db
    .select({ id: orders.id })
    .from(orders)
    .where(eq(orders.userId, userId))
    .orderBy(desc(orders.placedAt))
    .limit(1);

  return (
    <main className="min-h-screen p-4 max-w-6xl mx-auto space-y-4">
      <header className="flex items-center justify-between border-b border-zinc-800 pb-3">
        <div>
          <h1 className="text-xl font-bold">Twiggy Genie</h1>
          {user && (
            <p className="text-xs text-zinc-400">
              {user.name} · {user.city} · {user.diet}
              {user.allergens.length ? ` · no ${user.allergens.join(", ")}` : ""}
              {user.budget ? ` · budget ₹${user.budget}` : ""}
            </p>
          )}
        </div>
        <Link
          href="/profile"
          className="rounded-lg bg-zinc-800 hover:bg-zinc-700 px-3 py-1.5 text-xs font-medium"
        >
          Profile &amp; MCP Token
        </Link>
      </header>
      <GenieWorkspace initialOrderId={latestOrder?.id ?? null} />
    </main>
  );
}
