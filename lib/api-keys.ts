import "server-only";

import { eq } from "drizzle-orm";

import { db } from "@/lib/db";
import { apiKey } from "@/lib/db/schema";

/** MotionStudio API keys for Claude Code's MCP connection: `ms_` + 32 random bytes, stored as a SHA-256 hash. */

const PREFIX = "ms_";

async function hashKey(key: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
  return Buffer.from(digest).toString("hex");
}

export type StoredKey = typeof apiKey.$inferSelect;

export async function getCurrentKey(userId: string): Promise<StoredKey | null> {
  const [row] = await db.select().from(apiKey).where(eq(apiKey.userId, userId)).limit(1);
  return row ?? null;
}

/** Creates a new key, replacing any existing one (the old one stops working). Returns the full key once. */
export async function createKey(userId: string): Promise<{ row: StoredKey; secret: string }> {
  const secret = PREFIX + Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64url");
  const values = { userId, keyHash: await hashKey(secret), start: secret.slice(0, 9) };
  const [, [row]] = await db.batch([db.delete(apiKey).where(eq(apiKey.userId, userId)), db.insert(apiKey).values(values).returning()]);
  return { row: row!, secret };
}

export async function revokeKeys(userId: string) {
  await db.delete(apiKey).where(eq(apiKey.userId, userId));
}

/** The key's owner, or null when it's unknown or revoked. Records when it was last used. */
export async function verifyKey(key: string): Promise<{ userId: string; keyId: string } | null> {
  if (!key.startsWith(PREFIX)) return null;
  const [row] = await db.select({ id: apiKey.id, userId: apiKey.userId }).from(apiKey).where(eq(apiKey.keyHash, await hashKey(key))).limit(1);
  if (!row) return null;
  // Best effort: a failed timestamp write must not fail the MCP call.
  db.update(apiKey)
    .set({ lastRequest: new Date() })
    .where(eq(apiKey.id, row.id))
    .catch(() => {});
  return { userId: row.userId, keyId: row.id };
}
