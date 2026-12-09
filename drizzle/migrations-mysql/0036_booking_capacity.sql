ALTER TABLE `booking_events` ADD `capacity` bigint DEFAULT 1 NOT NULL;
--> statement-breakpoint
CREATE TABLE `booking_reservations` (
	`id` varchar(191) NOT NULL,
	`event_id` varchar(191) NOT NULL,
	`starts_at` bigint NOT NULL,
	`created_at` bigint NOT NULL,
	CONSTRAINT `booking_reservations_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `booking_reservations` ADD CONSTRAINT `booking_reservations_event_id_booking_events_id_fk` FOREIGN KEY (`event_id`) REFERENCES `booking_events`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `booking_reservations_event_start_idx` ON `booking_reservations` (`event_id`,`starts_at`);
