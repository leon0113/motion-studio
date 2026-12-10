import "server-only";

import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";

import {
  assetFolder,
  getAudioAsset,
  ownsPublicId,
  signedUpload,
  uploadAudioBuffer,
  uploadFromUrl,
  type AssetKind,
} from "@/lib/cloudinary";
import {
  StudioError,
  requireProject,
  requireScene,
  saveVoiceClip,
} from "@/lib/db/queries/studio";
import type { VoiceLine } from "@/lib/db/schema";
import { scriptLines, type StoryboardShot } from "@/lib/validation/script";
import { VOICE_INFO, estimateChars } from "@/lib/voice/options";
import { VoiceError, elevenLabsCredits, synthesize, voiceStatus } from "@/lib/voice/tts";

import { projectIdField, safely, sceneIdField, text } from "../shared";

const fileName = z
  .string()
  .regex(/^[a-z0-9][a-z0-9-]{0,59}$/, 'Use a lowercase slug, e.g. "scene-01".')
  .describe(
    'The file\'s name in the project folder, without extension, e.g. "scene-01".',
  );

const lineSchema = z.strictObject({
  line: z
    .int()
    .min(1)
    .describe("The script line number (1-based, as in get_project)."),
  start: z
    .number()
    .min(0)
    .describe("Where the line starts inside the file, in seconds."),
  end: z
    .number()
    .positive()
    .describe("Where the line ends inside the file, in seconds."),
  text: z
    .string()
    .max(200)
    .optional()
    .describe("The line's text — only needed if no script is saved."),
  words: z
    .array(
      z.strictObject({
        w: z.string().max(60),
        start: z.number().min(0),
        end: z.number().positive(),
      }),
    )
    .max(40)
    .optional()
    .describe(
      "Word times inside the file (e.g. from Whisper), if you have them.",
    ),
});

/** The voiceover file: an upload checked against this project's voice folder, or a URL copied into it. */
async function resolveVoiceFile(
  userId: string,
  projectId: string,
  publicId: string | undefined,
  url: string | undefined,
  name: string,
) {
  if (publicId) {
    if (!ownsPublicId(publicId, userId, projectId, "voice")) {
      throw new StudioError(
        `That publicId isn't in this project's voice folder. Get an upload target with get_upload_target (kind "voice") and upload there.`,
      );
    }
    const found = await getAudioAsset(publicId);
    if (!found)
      throw new StudioError(
        `No uploaded file "${publicId}". Check the curl upload succeeded, then try again.`,
      );
    return found;
  }
  return uploadFromUrl(url!, assetFolder(userId, projectId, "voice"), name);
}

/** Provider errors become StudioErrors, so the agent reads their instructions as written. */
async function voiced<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof VoiceError) throw new StudioError(error.message);
    throw error;
  }
}

/**
 * get_voice_status, generate_voice_line, get_upload_target, save_generated_audio — the voice comes
 * first and sets every time in the video.
 */
export function registerVoiceTools(server: McpServer, userId: string) {
  server.registerTool(
    "get_voice_status",
    {
      title: "Check the project's voice",
      description:
        "Returns the project's narration voice (provider, language, voice name) and the ElevenLabs credits left this month (characters), with an estimate of whether they cover the saved script. Call it before voicing.",
      inputSchema: z.strictObject({ projectId: projectIdField }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    safely("get_voice_status", async ({ projectId }: { projectId: string }) => {
      const project = await requireProject(userId, projectId);
      const info = VOICE_INFO[project.voice];
      const status = await voiceStatus();
      const scriptChars = project.script
        ? scriptLines(project.script).reduce((n, l) => n + l.text.replace(/\*/g, "").length, 0)
        : estimateChars(project.targetSeconds);
      const out = [
        `Voice: **${info.providerName} · ${info.languageName}**${
          info.provider === "elevenlabs"
            ? status.elevenlabs.ok && status.elevenlabs.voiceName ? ` (${status.elevenlabs.voiceName})` : ""
            : status.fish.ok && status.fish.voiceName ? ` (${status.fish.voiceName})` : ""
        }.`,
        `Script: about ${scriptChars} characters${project.script ? "" : " (estimated from the target length; no script saved yet)"}.`,
      ];
      if (status.elevenlabs.ok) {
        out.push(`ElevenLabs credits left: ${status.elevenlabs.remaining} of ${status.elevenlabs.limit} characters${status.elevenlabs.resetsAt ? ` (resets ${status.elevenlabs.resetsAt.slice(0, 10)})` : ""}.`);
        if (info.provider === "elevenlabs" && status.elevenlabs.remaining < scriptChars) {
          out.push(
            "⚠ Not enough ElevenLabs credits for this script. Don't start: tell the user to switch the voice to Fish Audio · English in the Voice tab (one narrator per video).",
          );
        }
      } else {
        out.push(`ElevenLabs: ${status.elevenlabs.message}`);
      }
      if (!status.fish.ok) out.push(`Fish Audio: ${status.fish.message}`);
      return text(out.join("\n"));
    }),
  );

  server.registerTool(
    "generate_voice_line",
    {
      title: "Voice one script line",
      description:
        "Speaks ONE script line in the project's voice (ElevenLabs or Fish Audio — the user picks it in the studio; the keys are on the server) and stores the MP3 in the project's voice folder. Returns its url and exact length. Download it into vo/ (curl -sSL -o vo/<name>.mp3 <url>), then join each scene's lines and save_generated_audio. Each call costs credits: never voice the same text twice.",
      inputSchema: z.strictObject({
        projectId: projectIdField,
        line: z.int().min(1).describe("The script line number (1-based, as in get_project). Its saved text is spoken, without the * marks."),
        name: fileName,
        text: z
          .string()
          .min(1)
          .max(400)
          .optional()
          .describe("The text to speak — only when no script is saved yet. Otherwise the saved line is used."),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    safely(
      "generate_voice_line",
      async (a: { projectId: string; line: number; name: string; text?: string }) => {
        const project = await requireProject(userId, a.projectId);
        const saved = project.script ? scriptLines(project.script).find((l) => l.n === a.line)?.text : undefined;
        if (project.script && !saved) throw new StudioError(`Line ${a.line} isn't in the saved script.`);
        const spoken = (saved ?? a.text ?? "").replace(/\*/g, "").trim();
        if (!spoken) throw new StudioError(`Line ${a.line} needs text — no script is saved yet.`);

        const info = VOICE_INFO[project.voice];
        const speech = await voiced(() => synthesize(project.voice, spoken));
        const asset = await uploadAudioBuffer(speech.audio, `${assetFolder(userId, a.projectId, "voice")}/lines`, a.name);
        const credits = info.provider === "elevenlabs" ? await elevenLabsCredits().catch(() => null) : null;

        return text(
          [
            `Line ${a.line} voiced by ${speech.providerName} · ${speech.voiceName}: ${asset.durationSec.toFixed(2)}s.`,
            `url: ${asset.url}`,
            `"${spoken}"`,
            credits ? `ElevenLabs credits left: ${credits.remaining}.` : "",
            "",
            `Download: curl -sSL -o vo/${a.name}.mp3 "${asset.url}"`,
            `Use voiceName "${speech.voiceName}" in save_generated_audio.`,
          ]
            .filter(Boolean)
            .join("\n"),
        );
      },
    ),
  );

  server.registerTool(
    "get_upload_target",
    {
      title: "Get an upload target",
      description:
        "Returns a signed, single-use Cloudinary upload (valid 1 hour) for one audio file in this project's folder, with a ready-to-run curl command. Use it to upload a file you made locally — e.g. a scene's joined voiceover (vo/scene-01.mp3) — then pass the returned publicId to save_generated_audio. Uploading the same name again replaces the file.",
      inputSchema: z.strictObject({
        projectId: projectIdField,
        kind: z
          .enum(["voice", "sound", "music"])
          .default("voice")
          .describe("What the file is."),
        name: fileName,
      }),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    safely(
      "get_upload_target",
      async ({
        projectId,
        kind,
        name,
      }: {
        projectId: string;
        kind: AssetKind;
        name: string;
      }) => {
        await requireProject(userId, projectId);
        const target = await signedUpload(
          assetFolder(userId, projectId, kind),
          name,
        );
        const form = Object.entries(target.fields)
          .map(([k, v]) => `-F "${k}=${v}"`)
          .join(" ");
        return text(
          [
            `Upload target for "${name}" (valid until ${target.expiresAt}):`,
            "",
            "```bash",
            `curl -sS -X POST ${target.url} -F "file=@<path-to-your-file>" ${form}`,
            "```",
            "",
            `Then call save_generated_audio with publicId "${target.publicId}".`,
          ].join("\n"),
        );
      },
    ),
  );

  server.registerTool(
    "save_generated_audio",
    {
      title: "Save a scene's voiceover",
      description:
        "Saves ONE voiceover file for a scene — its lines' clips joined with their breaths — and each line's start/end inside it; the scene's length becomes the last line's end plus tail_sec. Pass publicId (a file you uploaded via get_upload_target) or url (a public https audio URL, e.g. a single generate_voice_line clip; it's copied to Cloudinary). Saving again for the same scene replaces it. Build the scene's captions on these times.",
      inputSchema: z.strictObject({
        projectId: projectIdField,
        sceneId: sceneIdField,
        publicId: z
          .string()
          .max(300)
          .optional()
          .describe("The uploaded file's publicId (from get_upload_target)."),
        url: z
          .url({ protocol: /^https$/ })
          .max(2000)
          .optional()
          .describe(
            "Or: a public https URL of the audio to copy into the project.",
          ),
        voiceName: z
          .string()
          .min(1)
          .max(80)
          .describe(
            'The voice used (generate_voice_line reports it), e.g. "Brian". Use the same voice for every scene.',
          ),
        lines: z
          .array(lineSchema)
          .min(1)
          .max(40)
          .describe(
            "The script lines in this file, in order, with their times inside it.",
          ),
        tail_sec: z
          .number()
          .min(0)
          .max(3)
          .default(0.5)
          .describe(
            "Hold after the last line before the next scene (default 0.5 s).",
          ),
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    safely(
      "save_generated_audio",
      async (a: {
        projectId: string;
        sceneId: string;
        publicId?: string;
        url?: string;
        voiceName: string;
        lines: z.infer<typeof lineSchema>[];
        tail_sec: number;
      }) => {
        if (!a.publicId === !a.url)
          throw new StudioError(
            "Pass exactly one of publicId (an uploaded file) or url (a public https audio URL).",
          );
        const project = await requireProject(userId, a.projectId);
        const sc = await requireScene(userId, a.projectId, a.sceneId);

        // Lines: in order, non-overlapping, and (when there's a script) real lines of it.
        const script = project.script
          ? new Map(scriptLines(project.script).map((l) => [l.n, l.text]))
          : null;
        const shots = (
          Array.isArray(project.storyboard) ? project.storyboard : []
        ) as StoryboardShot[];
        const shotLines = sc.shotId
          ? shots.find((s) => s.id === sc.shotId)?.lines
          : undefined;
        let previousEnd = 0;
        const lines: VoiceLine[] = a.lines.map((l, i) => {
          if (l.end <= l.start)
            throw new StudioError(
              `Line ${l.line}: end (${l.end}s) must be after start (${l.start}s).`,
            );
          if (l.start < previousEnd - 0.01)
            throw new StudioError(
              `Line ${l.line} starts at ${l.start}s, before the previous line ends (${previousEnd}s). Lines must be in order without overlapping.`,
            );
          if (i > 0 && l.line <= a.lines[i - 1]!.line)
            throw new StudioError(
              `Lines must be in script order: line ${l.line} comes after line ${a.lines[i - 1]!.line}.`,
            );
          if (script && !script.has(l.line))
            throw new StudioError(
              `Line ${l.line} isn't in the saved script (it has ${script.size} lines).`,
            );
          if (shotLines && !shotLines.includes(l.line)) {
            throw new StudioError(
              `Line ${l.line} isn't in this scene's shot "${sc.shotId}" (lines ${shotLines.join(", ")}). Save each scene's own lines with its scene.`,
            );
          }
          const text = script?.get(l.line) ?? l.text;
          if (!text)
            throw new StudioError(
              `Line ${l.line} needs text — no script is saved yet.`,
            );
          previousEnd = l.end;
          return {
            line: l.line,
            text,
            start: l.start,
            end: l.end,
            ...(l.words?.length ? { words: l.words } : {}),
          };
        });

        // The file: verify an upload is in this project's voice folder, or copy a URL into it.
        const asset = await resolveVoiceFile(
          userId,
          a.projectId,
          a.publicId,
          a.url,
          `scene-${sc.position + 1}-${Date.now().toString(36)}`,
        );

        const lastEnd = lines[lines.length - 1]!.end;
        if (asset.durationSec > 0 && lastEnd > asset.durationSec + 0.05) {
          throw new StudioError(
            `The last line ends at ${lastEnd}s but the file is only ${asset.durationSec.toFixed(2)}s long. Measure the clips again (ffprobe) and resend the times.`,
          );
        }
        const sceneDuration = Math.round((lastEnd + a.tail_sec) * 100) / 100;
        await saveVoiceClip(
          userId,
          a.projectId,
          a.sceneId,
          {
            publicId: asset.publicId,
            url: asset.url,
            durationSec: asset.durationSec,
            voiceName: a.voiceName,
            lines,
          },
          sceneDuration,
        );

        return text(
          [
            `Saved the voiceover for "${sc.title}": ${lines.length} line(s), ${asset.durationSec.toFixed(2)}s file, voice ${a.voiceName}.`,
            `The scene is now ${sceneDuration}s (was ${sc.durationSec}s).`,
            lines
              .map(
                (l) =>
                  `- line ${l.line} ${l.start}–${l.end}s: "${l.text.replace(/\*/g, "")}"`,
              )
              .join("\n"),
            "",
            "Next: put each caption on its line's times (add_layer / update_layer start & end), then render_frames.",
          ].join("\n"),
        );
      },
    ),
  );
}
