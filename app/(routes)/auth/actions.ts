"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { checkAdminCredentials } from "@/lib/auth";
import { SIGN_IN_PATH, safeNextPath } from "@/lib/session";
import { SESSION_COOKIE, SESSION_MAX_AGE_SEC, createSessionToken } from "@/lib/session-token";

export type SignInState = { error?: string; email?: string };

export async function signInAction(_prev: SignInState, formData: FormData): Promise<SignInState> {
  const email = String(formData.get("email") ?? "");
  const password = String(formData.get("password") ?? "");
  if (!email.trim() || !password) return { error: "Enter your email and password.", email };

  if (!(await checkAdminCredentials(email, password))) {
    // Slow down guessing a little; this is a single-admin personal tool.
    await new Promise((r) => setTimeout(r, 600));
    return { error: "That email and password don't match.", email };
  }

  (await cookies()).set(SESSION_COOKIE, await createSessionToken(), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE_SEC,
  });
  redirect(safeNextPath(String(formData.get("next") ?? "")));
}

export async function signOutAction() {
  (await cookies()).delete(SESSION_COOKIE);
  redirect(SIGN_IN_PATH);
}
