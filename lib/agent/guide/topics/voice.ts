/** get_guide({ topic: "voice" }) — the voice comes first and sets every time in the video. */
export const voiceTopic = `# The voice

**The voice sets the timing; the picture follows it.** A single long clip dropped on a video timed from an estimate drifted 17 s against its captions. So: one clip per line, measured.

## Before you start
- **The user picks the voice in the studio** (Create Project, or the Voice tab): ElevenLabs · English, or Fish Audio · English. MotionStudio's server holds the keys and speaks every line through generate_voice_line. You never need a key, never choose the provider, and never use another TTS tool.
- **get_voice_status** shows the project's voice and the ElevenLabs credits left. If the voice is ElevenLabs and the credits won't cover the script, stop before generating: tell the user to switch the voice to Fish Audio · English in the Voice tab.
- **One narrator per video.** If the user switches the voice partway (e.g. ElevenLabs ran out), voice EVERY line again with the new voice and save every scene again — never mix two voices in one video.

## The steps
1. **One clip per line**, in order: generate_voice_line({ projectId, line, name: "scene-01-01" }) — scene, then line. It speaks the saved line (without the \`*\` marks) and returns the clip's url and exact length. One line at a time, never in parallel. **Look in \`vo/\` first**: a clip already there for a line whose text hasn't changed is reused, never generated again.
2. **Download each clip** into the project's workspace: \`curl -sSL -o vo/scene-01-01.mp3 "<url>"\`. Keep the lengths it reported (or measure with ffprobe) in \`vo/durations.txt\`.
3. **Lay out the times**: each line starts where the last one ended plus a breath — 0.25 s inside a shot, 0.5 s at the end of a shot. Keep a shot's lead-in.
4. **Join each scene's clips** into one file with those breaths (ffmpeg concat with short silences): \`vo/scene-01.mp3\`.
5. **Upload it**: get_upload_target({ projectId, kind: "voice", name: "scene-01" }) returns a curl command — run it with \`file=@vo/scene-01.mp3\`. (A scene that is a single line can skip this: pass that clip's url straight to save_generated_audio.)
6. **save_generated_audio once per scene**: { projectId, sceneId, publicId (or url), voiceName, lines: [{ line, start, end }] } — each line's start and end inside the joined file; voiceName as generate_voice_line reported it. The scene's length becomes the last line's end + 0.5 s. 8–12 saves for a short, never one per line.
7. Build the scenes on those times: each caption layer starts and ends on its line's times.
8. Write the voice (provider and name) and each saved scene into progress.md, so a later session keeps the same voice.

## If a call fails
- **"ElevenLabs credits are used up"**: stop voicing. Tell the user to switch the voice to Fish Audio · English in the Voice tab, then voice every line again.
- **Rate limited**: wait a few seconds and retry that one line.
- Anything else: retry once, then tell the user what the error said.

## Cost
Credits are billed by the text, not by the number of calls: one clip per line costs the same as one long clip. What costs more is the **same text twice** — generate each line once and keep it. To fix one line, regenerate only that line, re-join its scene and save that scene again.

## Word timing (optional)
Lines are exact; words inside a line are spread evenly across its clip — fine for 3–8 word lines. If the user has Whisper installed, run it on the same clips for word times, then keep the approved script's words and take only the times (Whisper can mishear). Never require it.

## Never
An API key anywhere. Another TTS provider or MCP. One clip for the whole script. Captions timed from an estimate once the voice exists. The same line generated twice. Two voices in one video.`
