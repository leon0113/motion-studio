import { NextResponse } from "next/server";

import type { ApiErrorBody, ApiKeyInfo } from "@/lib/api";
import { createKey, getCurrentKey, revokeKeys, type StoredKey } from "@/lib/api-keys";
import { getApiUser } from "@/lib/session";

/**
 * The admin's MotionStudio API key — the one Claude Code sends to /api/mcp.
 * One key: POST replaces it (the old one stops working), DELETE revokes it.
 * The full key is returned ONLY by POST, once; only its hash is stored.
 */

const unauthorized = () => NextResponse.json<ApiErrorBody>({ message: "Sign in to continue." }, { status: 401 });

function toInfo(key: StoredKey): ApiKeyInfo {
  return {
    id: key.id,
    start: key.start,
    createdAt: key.createdAt.toISOString(),
    lastRequest: key.lastRequest ? key.lastRequest.toISOString() : null,
  };
}

/** GET /api/keys — the current key's metadata (never the key itself), or null. */
export async function GET() {
  const user = await getApiUser();
  if (!user) return unauthorized();
  const current = await getCurrentKey(user.id);
  return NextResponse.json({ key: current ? toInfo(current) : null });
}

/** POST /api/keys — create a key, replacing any existing one. Returns the full key once. */
export async function POST() {
  const user = await getApiUser();
  if (!user) return unauthorized();
  const { row, secret } = await createKey(user.id);
  return NextResponse.json({ key: toInfo(row), secret }, { status: 201 });
}

/** DELETE /api/keys — revoke the key; Claude Code loses access until a new one is created. */
export async function DELETE() {
  const user = await getApiUser();
  if (!user) return unauthorized();
  await revokeKeys(user.id);
  return NextResponse.json({ ok: true });
}
