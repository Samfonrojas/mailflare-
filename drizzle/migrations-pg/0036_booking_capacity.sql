ALTER TABLE "booking_events" ADD COLUMN "capacity" bigint DEFAULT 1 NOT NULL;
--> statement-breakpoint
CREATE TABLE "booking_reservations" (
	"id" text PRIMARY KEY NOT NULL,
	"event_id" text NOT NULL,
	"starts_at" bigint NOT NULL,
	"created_at" bigint NOT NULL
);
--> statement-breakpoint
ALTER TABLE "booking_reservations" ADD CONSTRAINT "booking_reservations_event_id_booking_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."booking_events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "booking_reservations_event_start_idx" ON "booking_reservations" USING btree ("event_id","starts_at");
