-- Group bookings: several guests can take the same slot while the event has seats left. A default of one
-- preserves the historical single-booking behaviour for every existing event.
ALTER TABLE `booking_events` ADD `capacity` integer DEFAULT 1 NOT NULL;
--> statement-breakpoint
-- One row per successful booking at a slot; the count is used to show the remaining seats.
CREATE TABLE `booking_reservations` (
	`id` text PRIMARY KEY NOT NULL,
	`event_id` text NOT NULL,
	`starts_at` integer NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`event_id`) REFERENCES `booking_events`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `booking_reservations_event_start_idx` ON `booking_reservations` (`event_id`,`starts_at`);
