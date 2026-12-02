CREATE TABLE "booking_blocks" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"label" text DEFAULT '' NOT NULL,
	"time_zone" text DEFAULT 'UTC' NOT NULL,
	"start_date" text NOT NULL,
	"end_date" text,
	"all_day" boolean DEFAULT true NOT NULL,
	"start_time" text,
	"end_time" text,
	"repeat" text DEFAULT 'none' NOT NULL,
	"weekdays" text DEFAULT '[]' NOT NULL,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "booking_date_overrides" (
	"id" text PRIMARY KEY NOT NULL,
	"event_id" text NOT NULL,
	"date" text NOT NULL,
	"time_ranges" text DEFAULT '[]' NOT NULL,
	"created_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "booking_event_rules" (
	"event_id" text PRIMARY KEY NOT NULL,
	"buffer_before_minutes" bigint DEFAULT 0 NOT NULL,
	"buffer_after_minutes" bigint DEFAULT 0 NOT NULL,
	"min_notice_minutes" bigint DEFAULT 60 NOT NULL,
	"max_days_ahead" bigint DEFAULT 14 NOT NULL,
	"max_per_day" bigint,
	"availability_mode" text DEFAULT 'weekly' NOT NULL,
	"updated_at" bigint NOT NULL
);
--> statement-breakpoint
ALTER TABLE "booking_blocks" ADD CONSTRAINT "booking_blocks_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_date_overrides" ADD CONSTRAINT "booking_date_overrides_event_id_booking_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."booking_events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_event_rules" ADD CONSTRAINT "booking_event_rules_event_id_booking_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."booking_events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "booking_blocks_user_idx" ON "booking_blocks" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "booking_date_overrides_event_date_idx" ON "booking_date_overrides" USING btree ("event_id","date");