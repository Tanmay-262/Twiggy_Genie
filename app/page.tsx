import Link from "next/link";
import { getSessionUserId } from "@/lib/auth/session";

export default async function HomePage() {
  const userId = await getSessionUserId();

  return (
    <main className="min-h-screen flex items-center justify-center p-8">
      <div className="max-w-md w-full rounded-xl border border-zinc-800 bg-zinc-900 p-6 text-center space-y-4">
        <h1 className="text-3xl font-bold tracking-tight">Twiggy Genie</h1>
        <p className="text-sm text-zinc-400">
          {userId
            ? "You are logged in. Streaming Genie chat & live cart coming in Steps 2–4."
            : "Sign up or log in to order safely with Twiggy Genie."}
        </p>
        <div className="flex gap-3 justify-center">
          {userId ? (
            <Link
              href="/profile"
              className="rounded-lg bg-emerald-600 hover:bg-emerald-500 px-4 py-2 text-sm font-medium"
            >
              Profile &amp; MCP Token
            </Link>
          ) : (
            <Link
              href="/login"
              className="rounded-lg bg-emerald-600 hover:bg-emerald-500 px-4 py-2 text-sm font-medium"
            >
              Log In / Sign Up
            </Link>
          )}
        </div>
      </div>
    </main>
  );
}
