import "server-only";

import { VOICE_INFO, type VoiceOption, type VoiceStatus } from "./options";

/**
 * Server-side text-to-speech. The keys and voice ids come from env (.env.local) and never leave the server:
 *   ELEVENLABS_API_KEY, ELEVENLABS_VOICE_ID_EN, ELEVENLABS_MODEL (optional)
 *   FISH_AUDIO_API_KEY, FISH_AUDIO_VOICE_ID_EN, FISH_AUDIO_MODEL (optional)
 */

const ELEVENLABS = "https://api.elevenlabs.io";
const FISH = "https://api.fish.audio";

/** A voice problem whose message is written for Claude Code and the user (safe to show as-is). */
export class VoiceError extends Error {
  constructor(
    message: string,
    readonly code: "not-configured" | "quota" | "provider" = "provider",
  ) {
    super(message);
  }
}

function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new VoiceError(`${name} isn't set on the MotionStudio server. Tell the user to add it to .env.local and restart.`, "not-configured");
  return value;
}

function voiceId(option: VoiceOption): string {
  return option === "elevenlabs-en" ? env("ELEVENLABS_VOICE_ID_EN") : env("FISH_AUDIO_VOICE_ID_EN");
}

/** A short excerpt of a provider's error body, without echoing anything sensitive. */
async function errorDetail(response: Response): Promise<{ code: string; message: string }> {
  const text = await response.text().catch(() => "");
  try {
    const json = JSON.parse(text) as { detail?: { status?: string; code?: string; message?: string } | string; message?: string; code?: string };
    const detail = typeof json.detail === "object" ? json.detail : undefined;
    return {
      code: String(detail?.status ?? detail?.code ?? json.code ?? ""),
      message: String(detail?.message ?? (typeof json.detail === "string" ? json.detail : json.message) ?? "").slice(0, 240),
    };
  } catch {
    return { code: "", message: text.slice(0, 240) };
  }
}

// ── Voice names (cached per server process) ───────────────────────────────────────────────────

const names = new Map<string, string>();

async function voiceName(option: VoiceOption): Promise<string> {
  const id = voiceId(option);
  const cached = names.get(id);
  if (cached) return cached;
  let name: string | undefined;
  try {
    if (VOICE_INFO[option].provider === "elevenlabs") {
      const r = await fetch(`${ELEVENLABS}/v1/voices/${encodeURIComponent(id)}`, { headers: { "xi-api-key": env("ELEVENLABS_API_KEY") } });
      if (r.ok) name = ((await r.json()) as { name?: string }).name;
    } else {
      const r = await fetch(`${FISH}/model/${encodeURIComponent(id)}`, { headers: { Authorization: `Bearer ${env("FISH_AUDIO_API_KEY")}` } });
      if (r.ok) name = ((await r.json()) as { title?: string }).title;
    }
  } catch {
    // fall through to the id
  }
  // "Brian - Deep, Resonant and Comforting" → "Brian"
  const short = (name ?? id).split(" - ")[0]!.trim();
  names.set(id, short);
  return short;
}

// ── Credits ───────────────────────────────────────────────────────────────────────────────────

export async function elevenLabsCredits(): Promise<{ remaining: number; limit: number; resetsAt: string | null }> {
  const r = await fetch(`${ELEVENLABS}/v1/user/subscription`, { headers: { "xi-api-key": env("ELEVENLABS_API_KEY") }, cache: "no-store" });
  if (!r.ok) {
    const { message } = await errorDetail(r);
    throw new VoiceError(`ElevenLabs couldn't report the credits (${r.status}${message ? `: ${message}` : ""}).`);
  }
  const s = (await r.json()) as { character_count: number; character_limit: number; next_character_count_reset_unix?: number };
  return {
    remaining: Math.max(0, s.character_limit - s.character_count),
    limit: s.character_limit,
    resetsAt: s.next_character_count_reset_unix ? new Date(s.next_character_count_reset_unix * 1000).toISOString() : null,
  };
}

export async function voiceStatus(): Promise<VoiceStatus> {
  const message = (e: unknown) => (e instanceof Error ? e.message : "Unavailable.");
  const [credits, elName, fishName] = await Promise.allSettled([elevenLabsCredits(), voiceName("elevenlabs-en"), voiceName("fish-en")]);
  return {
    elevenlabs:
      credits.status === "fulfilled"
        ? { ok: true, ...credits.value, voiceName: elName.status === "fulfilled" ? elName.value : null }
        : { ok: false, message: message(credits.reason) },
    fish: process.env.FISH_AUDIO_API_KEY && process.env.FISH_AUDIO_VOICE_ID_EN
      ? { ok: true, voiceName: fishName.status === "fulfilled" ? fishName.value : null }
      : { ok: false, message: "FISH_AUDIO_API_KEY or FISH_AUDIO_VOICE_ID_EN isn't set." },
  };
}

// ── Speech ────────────────────────────────────────────────────────────────────────────────────

export type Speech = { audio: Buffer; voiceName: string; providerName: string };

/** Speaks one line in the project's voice. Returns MP3 bytes. */
export async function synthesize(option: VoiceOption, text: string): Promise<Speech> {
  const info = VOICE_INFO[option];
  const audio = info.provider === "elevenlabs" ? await elevenLabsSpeech(option, text) : await fishSpeech(option, text);
  return { audio, voiceName: await voiceName(option), providerName: info.providerName };
}

async function elevenLabsSpeech(option: VoiceOption, text: string): Promise<Buffer> {
  const r = await fetch(`${ELEVENLABS}/v1/text-to-speech/${encodeURIComponent(voiceId(option))}?output_format=mp3_44100_128`, {
    method: "POST",
    headers: { "xi-api-key": env("ELEVENLABS_API_KEY"), "content-type": "application/json", accept: "audio/mpeg" },
    body: JSON.stringify({
      text,
      model_id: process.env.ELEVENLABS_MODEL || "eleven_multilingual_v2",
      voice_settings: { stability: 0.5, similarity_boost: 0.75, style: 0, use_speaker_boost: true },
    }),
  });
  if (r.ok) return Buffer.from(await r.arrayBuffer());

  const { code, message } = await errorDetail(r);
  if (code === "quota_exceeded" || /quota|credits?/i.test(message)) {
    throw new VoiceError(
      "ElevenLabs credits are used up. Stop voicing. Tell the user to switch this project's voice to Fish Audio · English in the studio's Voice tab, then voice EVERY line again with Fish (one narrator per video — never mix voices).",
      "quota",
    );
  }
  if (code === "paid_plan_required") {
    throw new VoiceError("This ElevenLabs voice needs a paid plan for API use. Tell the user to set ELEVENLABS_VOICE_ID_EN to a built-in (premade) voice.", "not-configured");
  }
  throw new VoiceError(`ElevenLabs couldn't speak the line (${r.status}${message ? `: ${message}` : ""}). Retry once; if it fails again, tell the user.`);
}

async function fishSpeech(option: VoiceOption, text: string): Promise<Buffer> {
  const r = await fetch(`${FISH}/v1/tts`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env("FISH_AUDIO_API_KEY")}`,
      "content-type": "application/json",
      model: process.env.FISH_AUDIO_MODEL || "s1",
    },
    body: JSON.stringify({ text, reference_id: voiceId(option), format: "mp3", mp3_bitrate: 128, normalize: true }),
  });
  if (r.ok) return Buffer.from(await r.arrayBuffer());

  const { message } = await errorDetail(r);
  if (r.status === 402 || /balance|credit|insufficient/i.test(message)) {
    throw new VoiceError("Fish Audio credits are used up too. Stop and tell the user: no voice provider has credits left this month.", "quota");
  }
  if (r.status === 429) throw new VoiceError("Fish Audio is rate-limiting. Wait a few seconds, then retry this line (one at a time).");
  throw new VoiceError(`Fish Audio couldn't speak the line (${r.status}${message ? `: ${message}` : ""}). Retry once; if it fails again, tell the user.`);
}
