import { NextResponse } from "next/server";

import type { ApiErrorBody } from "@/lib/api";
import { getProject, setProjectVoice } from "@/lib/db/queries/projects";
import { getApiUser } from "@/lib/session";
import { updateProjectSchema } from "@/lib/validation/project";

/** GET /api/projects/:id — one project, only if the signed-in user owns it (404 otherwise, never 403). */
export async function GET(_request: Request, { params }: RouteContext<"/api/projects/[id]">) {
  const user = await getApiUser();
  if (!user) return NextResponse.json<ApiErrorBody>({ message: "Sign in to continue." }, { status: 401 });

  const { id } = await params;
  const project = await getProject(user.id, id);
  if (!project) return NextResponse.json<ApiErrorBody>({ message: "Project not found." }, { status: 404 });

  return NextResponse.json({ project });
}

/** PATCH /api/projects/:id — change the narration voice (e.g. to Fish Audio when ElevenLabs credits run out). */
export async function PATCH(request: Request, { params }: RouteContext<"/api/projects/[id]">) {
  const user = await getApiUser();
  if (!user) return NextResponse.json<ApiErrorBody>({ message: "Sign in to continue." }, { status: 401 });

  const parsed = updateProjectSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json<ApiErrorBody>({ message: "Pick a voice." }, { status: 400 });

  const { id } = await params;
  const saved = await setProjectVoice(user.id, id, parsed.data.voice);
  if (!saved) return NextResponse.json<ApiErrorBody>({ message: "Project not found." }, { status: 404 });
  return NextResponse.json(saved);
}
