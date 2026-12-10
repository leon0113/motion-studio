"use client";

import { CheckIcon } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { cn } from "@/lib/utils";
import { VOICE_INFO, VOICE_OPTIONS, estimateChars, type VoiceOption, type VoiceStatus } from "@/lib/voice/options";

/**
 * Whether ElevenLabs can narrate a video of `seconds`: unknown while loading (allowed), otherwise
 * it needs to be configured and to have the credits for about that many characters.
 */
export function elevenLabsCovers(status: VoiceStatus | undefined, seconds: number): { ok: boolean; reason?: string } {
  if (!status) return { ok: true };
  if (!status.elevenlabs.ok) return { ok: false, reason: "Unavailable" };
  if (status.elevenlabs.remaining < estimateChars(seconds)) {
    return { ok: false, reason: status.elevenlabs.remaining === 0 ? "Credits used up" : "Not enough credits" };
  }
  return { ok: true };
}

/** The voice a project should use: the user's pick, unless ElevenLabs can't cover it — then Fish Audio. */
export function effectiveVoice(choice: VoiceOption | null, status: VoiceStatus | undefined, seconds: number): VoiceOption {
  const covers = elevenLabsCovers(status, seconds).ok;
  const pick = choice ?? "elevenlabs-en";
  return VOICE_INFO[pick].provider === "elevenlabs" && !covers ? "fish-en" : pick;
}

function detail(option: VoiceOption, status: VoiceStatus | undefined): string {
  if (!status) return "Checking…";
  if (VOICE_INFO[option].provider === "elevenlabs") {
    const el = status.elevenlabs;
    if (!el.ok) return el.message;
    return `${el.voiceName ?? "Voice"} · ${el.remaining.toLocaleString()} of ${el.limit.toLocaleString()} credits left`;
  }
  return status.fish.ok ? `${status.fish.voiceName ?? "Voice"} · fallback when ElevenLabs runs out` : status.fish.message;
}

/** Voice cards (provider + language), in the style-card pattern: selected = yellow border + buttercream. */
export function VoicePicker({
  value,
  onChange,
  status,
  seconds,
  disabled,
}: {
  value: VoiceOption;
  onChange: (voice: VoiceOption) => void;
  status: VoiceStatus | undefined;
  seconds: number;
  disabled?: boolean;
}) {
  const covers = elevenLabsCovers(status, seconds);

  return (
    <RadioGroup
      value={value}
      onValueChange={(v) => onChange(v as VoiceOption)}
      aria-label="Narration voice"
      disabled={disabled}
      className="grid grid-cols-1 gap-3 @3xl:grid-cols-2"
    >
      {VOICE_OPTIONS.map((option) => {
        const info = VOICE_INFO[option];
        const blocked = info.provider === "elevenlabs" && !covers.ok;
        return (
          <label
            key={option}
            className={cn(
              "group/voice relative flex cursor-pointer flex-col gap-1 rounded-xl border bg-card p-4 transition-colors hover:bg-muted/40 has-data-checked:border-2 has-data-checked:border-brand has-data-checked:bg-brand-soft has-data-checked:p-[15px] has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50",
              blocked && "cursor-not-allowed opacity-60 hover:bg-card",
            )}
          >
            <span className="sr-only">
              <RadioGroupItem value={option} disabled={blocked || disabled} />
            </span>
            <span
              aria-hidden
              className="absolute top-3 right-3 hidden size-6 items-center justify-center rounded-full bg-primary text-primary-foreground group-has-data-checked/voice:flex"
            >
              <CheckIcon className="size-3.5" strokeWidth={3} />
            </span>
            <span className="flex items-center gap-2 pr-8">
              <span className="text-[15px] font-semibold text-foreground">{info.providerName}</span>
              <Badge variant="outline" className="h-6">
                {info.languageName}
              </Badge>
              {blocked && covers.reason ? (
                <Badge variant="outline" className="h-6 text-destructive">
                  {covers.reason}
                </Badge>
              ) : null}
            </span>
            <span className="text-[13px] leading-snug text-muted-foreground tabular-nums">{detail(option, status)}</span>
          </label>
        );
      })}
    </RadioGroup>
  );
}
