CREATE TABLE `booking_blocks` (
	`id` varchar(191) NOT NULL,
	`user_id` varchar(191) NOT NULL,
	`label` longtext NOT NULL DEFAULT (''),
	`time_zone` longtext NOT NULL DEFAULT ('UTC'),
	`start_date` longtext NOT NULL,
	`end_date` longtext,
	`all_day` boolean NOT NULL DEFAULT true,
	`start_time` longtext,
	`end_time` longtext,
	`repeat` varchar(64) NOT NULL DEFAULT 'none',
	`weekdays` longtext NOT NULL DEFAULT ('[]'),
	`created_at` bigint NOT NULL,
	`updated_at` bigint NOT NULL,
	CONSTRAINT `booking_blocks_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `booking_date_overrides` (
	`id` varchar(191) NOT NULL,
	`event_id` varchar(191) NOT NULL,
	`date` varchar(191) NOT NULL,
	`time_ranges` longtext NOT NULL DEFAULT ('[]'),
	`created_at` bigint NOT NULL,
	CONSTRAINT `booking_date_overrides_id` PRIMARY KEY(`id`),
	CONSTRAINT `booking_date_overrides_event_date_idx` UNIQUE(`event_id`,`date`)
);
--> statement-breakpoint
CREATE TABLE `booking_event_rules` (
	`event_id` varchar(191) NOT NULL,
	`buffer_before_minutes` bigint NOT NULL DEFAULT 0,
	`buffer_after_minutes` bigint NOT NULL DEFAULT 0,
	`min_notice_minutes` bigint NOT NULL DEFAULT 60,
	`max_days_ahead` bigint NOT NULL DEFAULT 14,
	`max_per_day` bigint,
	`availability_mode` varchar(64) NOT NULL DEFAULT 'weekly',
	`updated_at` bigint NOT NULL,
	CONSTRAINT `booking_event_rules_event_id` PRIMARY KEY(`event_id`)
);
--> statement-breakpoint
ALTER TABLE `booking_blocks` ADD CONSTRAINT `booking_blocks_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `booking_date_overrides` ADD CONSTRAINT `booking_date_overrides_event_id_booking_events_id_fk` FOREIGN KEY (`event_id`) REFERENCES `booking_events`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `booking_event_rules` ADD CONSTRAINT `booking_event_rules_event_id_booking_events_id_fk` FOREIGN KEY (`event_id`) REFERENCES `booking_events`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `booking_blocks_user_idx` ON `booking_blocks` (`user_id`);