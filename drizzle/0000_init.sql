CREATE TABLE "api_key" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"key_hash" text NOT NULL,
	"start" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"last_request" timestamp
);
--> statement-breakpoint
CREATE TABLE "element" (
	"id" text PRIMARY KEY NOT NULL,
	"project_id" text NOT NULL,
	"name" text NOT NULL,
	"role" text DEFAULT 'other' NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"code" text NOT NULL,
	"code_hash" text NOT NULL,
	"default_params" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "layer" (
	"id" text PRIMARY KEY NOT NULL,
	"scene_id" text NOT NULL,
	"z" integer NOT NULL,
	"kind" text NOT NULL,
	"name" text NOT NULL,
	"start" real DEFAULT 0 NOT NULL,
	"end" real,
	"box" jsonb NOT NULL,
	"opacity" real DEFAULT 1 NOT NULL,
	"code" text,
	"code_hash" text,
	"element_ref" text,
	"params" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"text" text,
	"style" jsonb,
	"fonts" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"pin_to" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "project" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"title" text NOT NULL,
	"motion_style" text NOT NULL,
	"input_mode" text NOT NULL,
	"brief" text NOT NULL,
	"target_seconds" integer NOT NULL,
	"voice" text DEFAULT 'elevenlabs-en' NOT NULL,
	"script" text,
	"storyboard" jsonb,
	"version" integer DEFAULT 1 NOT NULL,
	"selected_scene_id" text,
	"agent_activity_at" timestamp,
	"agent_activity" text,
	"poster_url" text,
	"poster_version" integer,
	"poster_time_sec" real,
	"duration_sec" real DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "render_request" (
	"id" text PRIMARY KEY NOT NULL,
	"project_id" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"request" jsonb NOT NULL,
	"result" jsonb,
	"error" text,
	"claimed_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "scene" (
	"id" text PRIMARY KEY NOT NULL,
	"project_id" text NOT NULL,
	"position" integer NOT NULL,
	"shot_id" text,
	"title" text NOT NULL,
	"duration_sec" real NOT NULL,
	"join" text DEFAULT 'cut' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sound" (
	"id" text PRIMARY KEY NOT NULL,
	"project_id" text NOT NULL,
	"kind" text NOT NULL,
	"scene_id" text,
	"name" text NOT NULL,
	"at_sec" real DEFAULT 0 NOT NULL,
	"public_id" text NOT NULL,
	"url" text NOT NULL,
	"duration_sec" real NOT NULL,
	"volume" real NOT NULL,
	"trim_start" real DEFAULT 0 NOT NULL,
	"trim_end" real,
	"fade_in" real DEFAULT 0 NOT NULL,
	"fade_out" real DEFAULT 0 NOT NULL,
	"source" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "voice_clip" (
	"id" text PRIMARY KEY NOT NULL,
	"project_id" text NOT NULL,
	"scene_id" text NOT NULL,
	"public_id" text NOT NULL,
	"url" text NOT NULL,
	"duration_sec" real NOT NULL,
	"voice_name" text NOT NULL,
	"lines" jsonb NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "element" ADD CONSTRAINT "element_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "layer" ADD CONSTRAINT "layer_scene_id_scene_id_fk" FOREIGN KEY ("scene_id") REFERENCES "public"."scene"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "render_request" ADD CONSTRAINT "render_request_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scene" ADD CONSTRAINT "scene_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sound" ADD CONSTRAINT "sound_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sound" ADD CONSTRAINT "sound_scene_id_scene_id_fk" FOREIGN KEY ("scene_id") REFERENCES "public"."scene"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "voice_clip" ADD CONSTRAINT "voice_clip_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "voice_clip" ADD CONSTRAINT "voice_clip_scene_id_scene_id_fk" FOREIGN KEY ("scene_id") REFERENCES "public"."scene"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "api_key_keyHash_idx" ON "api_key" USING btree ("key_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "element_projectId_name_idx" ON "element" USING btree ("project_id","name");--> statement-breakpoint
CREATE INDEX "layer_sceneId_z_idx" ON "layer" USING btree ("scene_id","z");--> statement-breakpoint
CREATE INDEX "project_userId_updatedAt_idx" ON "project" USING btree ("user_id","updated_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "render_request_projectId_status_idx" ON "render_request" USING btree ("project_id","status");--> statement-breakpoint
CREATE INDEX "scene_projectId_position_idx" ON "scene" USING btree ("project_id","position");--> statement-breakpoint
CREATE INDEX "sound_projectId_idx" ON "sound" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "sound_sceneId_idx" ON "sound" USING btree ("scene_id");--> statement-breakpoint
CREATE UNIQUE INDEX "voice_clip_sceneId_idx" ON "voice_clip" USING btree ("scene_id");--> statement-breakpoint
CREATE INDEX "voice_clip_projectId_idx" ON "voice_clip" USING btree ("project_id");