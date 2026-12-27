"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"] as const;
const DIETS = ["veg", "jain", "eggetarian", "nonveg"] as const;

export default function ProfilePage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("Bengaluru");
  const [diet, setDiet] = useState("veg");
  const [allergens, setAllergens] = useState("");
  const [budget, setBudget] = useState("");
  const [mcpToken, setMcpToken] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/profile")
      .then(async (res) => {
        if (res.status === 401) {
          router.push("/login");
          return;
        }
        const data = await res.json();
        if (data.user) {
          setEmail(data.user.email);
          setName(data.user.name);
          setAddress(data.user.address);
          setCity(data.user.city);
          setDiet(data.user.diet);
          setAllergens((data.user.allergens || []).join(", "));
          setBudget(data.user.budget ? String(data.user.budget) : "");
        }
      })
      .finally(() => setLoading(false));
  }, [router]);

  async function saveProfile(regenerateMcpToken = false) {
    setSaving(true);
    setMsg(null);
    setError(null);
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          address,
          city,
          diet,
          allergens: allergens
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
          budget: budget ? Number(budget) : null,
          regenerateMcpToken,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Update failed");
      if (data.mcpToken) setMcpToken(data.mcpToken);
      setMsg(regenerateMcpToken ? "Profile saved & new MCP token generated." : "Profile saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save");
    } finally {
      setSaving(false);
    }
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
  }

  if (loading) {
    return <main className="p-8 text-zinc-400">Loading profile...</main>;
  }

  return (
    <main className="min-h-screen flex items-center justify-center p-6">
      <div className="w-full max-w-lg rounded-xl border border-zinc-800 bg-zinc-900 p-6 space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold">Profile &amp; MCP Token</h1>
            <p className="text-xs text-zinc-400">{email}</p>
          </div>
          <div className="flex gap-3 text-sm">
            <Link href="/" className="text-emerald-400 hover:underline">
              Genie Chat
            </Link>
            <button onClick={handleLogout} className="text-zinc-400 hover:text-red-400">
              Log Out
            </button>
          </div>
        </div>

        {msg && (
          <div className="rounded bg-emerald-950/60 border border-emerald-800 px-3 py-2 text-sm text-emerald-300">
            {msg}
          </div>
        )}
        {error && (
          <div className="rounded bg-red-950/60 border border-red-800 px-3 py-2 text-sm text-red-300">
            {error}
          </div>
        )}

        <div className="space-y-3">
          <div>
            <label className="block text-xs text-zinc-400 mb-1">Name</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs text-zinc-400 mb-1">Address</label>
            <input
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full rounded bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-zinc-400 mb-1">City</label>
              <select
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full rounded bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm"
              >
                {CITIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Diet</label>
              <select
                value={diet}
                onChange={(e) => setDiet(e.target.value)}
                className="w-full rounded bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm"
              >
                {DIETS.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Allergens</label>
              <input
                value={allergens}
                onChange={(e) => setAllergens(e.target.value)}
                className="w-full rounded bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Budget (₹)</label>
              <input
                type="number"
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
                className="w-full rounded bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm"
              />
            </div>
          </div>
        </div>

        <div className="flex gap-3">
          <button
            type="button"
            disabled={saving}
            onClick={() => saveProfile(false)}
            className="flex-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 py-2 text-sm font-medium"
          >
            Save Profile
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => saveProfile(true)}
            className="flex-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 py-2 text-sm font-medium"
          >
            Regenerate MCP Token
          </button>
        </div>

        {mcpToken && (
          <div className="space-y-1">
            <p className="text-xs text-zinc-400">
              New MCP Bearer Token (copied/shown once):
            </p>
            <pre className="p-3 rounded bg-zinc-950 border border-zinc-800 text-xs break-all text-emerald-400">
              {mcpToken}
            </pre>
          </div>
        )}
      </div>
    </main>
  );
}
