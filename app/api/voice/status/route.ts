import { NextResponse } from "next/server";

import type { ApiErrorBody } from "@/lib/api";
import { getApiUser } from "@/lib/session";
import { voiceStatus } from "@/lib/voice/tts";

/** GET /api/voice/status — ElevenLabs credits left and whether each voice is configured. */
export async function GET() {
  if (!(await getApiUser())) return NextResponse.json<ApiErrorBody>({ message: "Sign in to continue." }, { status: 401 });
  return NextResponse.json(await voiceStatus());
}
