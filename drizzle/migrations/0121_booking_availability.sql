-- Per-host time off. A block applies to every booking event the user hosts; `end_date` is inclusive and null on a
-- weekly repeat means it never ends. Hourly blocks use their own time zone; all-day blocks span local midnights.
CREATE TABLE IF NOT EXISTS `booking_blocks` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`label` text DEFAULT '' NOT NULL,
	`time_zone` text DEFAULT 'UTC' NOT NULL,
	`start_date` text NOT NULL,
	`end_date` text,
	`all_day` integer DEFAULT true NOT NULL,
	`start_time` text,
	`end_time` text,
	`repeat` text DEFAULT 'none' NOT NULL,
	`weekdays` text DEFAULT '[]' NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `booking_blocks_user_idx` ON `booking_blocks` (`user_id`);
--> statement-breakpoint
-- Date-specific hours that replace an event's weekly ranges. An empty array closes the date; in explicit mode only
-- dates with a row here are bookable. Kept out of `booking_events` so the public page's whole-row select stays safe.
CREATE TABLE IF NOT EXISTS `booking_date_overrides` (
	`id` text PRIMARY KEY NOT NULL,
	`event_id` text NOT NULL,
	`date` text NOT NULL,
	`time_ranges` text DEFAULT '[]' NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`event_id`) REFERENCES `booking_events`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `booking_date_overrides_event_date_idx` ON `booking_date_overrides` (`event_id`,`date`);
--> statement-breakpoint
-- A missing row means the historical defaults (60 minutes' notice, 14 days ahead, no buffers, no daily cap).
CREATE TABLE IF NOT EXISTS `booking_event_rules` (
	`event_id` text PRIMARY KEY NOT NULL,
	`buffer_before_minutes` integer DEFAULT 0 NOT NULL,
	`buffer_after_minutes` integer DEFAULT 0 NOT NULL,
	`min_notice_minutes` integer DEFAULT 60 NOT NULL,
	`max_days_ahead` integer DEFAULT 14 NOT NULL,
	`max_per_day` integer,
	`availability_mode` text DEFAULT 'weekly' NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`event_id`) REFERENCES `booking_events`(`id`) ON UPDATE no action ON DELETE cascade
);
