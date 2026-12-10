/**
 * The voice a project is narrated in: a provider + a language. Chosen at Create Project, changeable
 * in the Voice tab. Client-safe (no keys): the voice ids live in env and are read in lib/voice/tts.ts.
 *
 * ElevenLabs is the primary provider; Fish Audio is the fallback when ElevenLabs credits run out.
 * Add Bangla here later (e.g. "elevenlabs-bn") — the ElevenLabs free plan can't use library voices via the API.
 */

export const VOICE_OPTIONS = ["elevenlabs-en", "fish-en"] as const;
export type VoiceOption = (typeof VOICE_OPTIONS)[number];

export type VoiceProvider = "elevenlabs" | "fish";

export const VOICE_INFO: Record<VoiceOption, { provider: VoiceProvider; language: "en"; providerName: string; languageName: string }> = {
  "elevenlabs-en": { provider: "elevenlabs", language: "en", providerName: "ElevenLabs", languageName: "English" },
  "fish-en": { provider: "fish", language: "en", providerName: "Fish Audio", languageName: "English" },
};

export const DEFAULT_VOICE: VoiceOption = "elevenlabs-en";

/** Narration runs about 15 characters per second; used to tell whether the credits cover a video. */
export const CHARS_PER_SECOND = 15;
export const estimateChars = (seconds: number) => Math.ceil(seconds * CHARS_PER_SECOND);

/** What the studio shows about the providers (GET /api/voice/status). */
export type VoiceStatus = {
  elevenlabs:
    | { ok: true; remaining: number; limit: number; resetsAt: string | null; voiceName: string | null }
    | { ok: false; message: string };
  fish: { ok: true; voiceName: string | null } | { ok: false; message: string };
};
