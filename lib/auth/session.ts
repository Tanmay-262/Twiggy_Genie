import { cookies } from "next/headers";
import { eq } from "drizzle-orm";
import { db } from "@/src/db";
import { users } from "@/src/db/schema";
import {
  hashMcpToken,
  signSessionCookie,
  verifySessionCookie,
  verifyShortLivedChatToken,
} from "./crypto";

export const SESSION_COOKIE_NAME = "tg_session";

export async function setSessionCookie(userId: string) {
  const store = await cookies();
  store.set(SESSION_COOKIE_NAME, signSessionCookie(userId), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 7 * 24 * 60 * 60,
  });
}

export async function clearSessionCookie() {
  const store = await cookies();
  store.delete(SESSION_COOKIE_NAME);
}

export async function getSessionUserId(): Promise<string | null> {
  const store = await cookies();
  const val = store.get(SESSION_COOKIE_NAME)?.value;
  if (!val) return null;
  return verifySessionCookie(val);
}

export async function authenticateMcpBearer(
  authHeader: string | null
): Promise<string | null> {
  if (!authHeader) return null;
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) return null;
  const token = match[1].trim();
  if (!token) return null;

  if (token.startsWith("tg_chat_")) {
    return verifyShortLivedChatToken(token);
  }

  const tokenHash = hashMcpToken(token);
  const [user] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.mcpTokenHash, tokenHash));

  return user?.id ?? null;
}
