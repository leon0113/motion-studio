import "server-only";

import { safeEqual } from "@/lib/session-token";

/**
 * Single-admin auth. There are no user accounts: the admin's login and password live in env
 * (ADMIN_EMAIL, ADMIN_PASSWORD), and every project belongs to the one fixed owner id below.
 */

/** The owner id stored on every project (project.user_id) and used in Cloudinary folders. */
export const ADMIN_USER_ID = "admin";

/** The header Claude Code sends to /api/mcp: `claude mcp add … --header "x-api-key: ms_…"`. */
export const MCP_API_KEY_HEADER = "x-api-key";

export type AdminUser = { id: string; name: string; email: string; image: null };

export function adminUser(): AdminUser {
  return { id: ADMIN_USER_ID, name: "Admin", email: process.env.ADMIN_EMAIL || "admin", image: null };
}

/** True when the login and password match the env credentials (both compared in constant time). */
export async function checkAdminCredentials(email: string, password: string): Promise<boolean> {
  const expectedEmail = process.env.ADMIN_EMAIL || "admin";
  const expectedPassword = process.env.ADMIN_PASSWORD;
  if (!expectedPassword) throw new Error("ADMIN_PASSWORD is not set. Add it to .env.local.");
  const [emailOk, passwordOk] = await Promise.all([
    safeEqual(email.trim().toLowerCase(), expectedEmail.trim().toLowerCase()),
    safeEqual(password, expectedPassword),
  ]);
  return emailOk && passwordOk;
}
