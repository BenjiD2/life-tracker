ALTER TABLE `trackers` ADD `total_units` integer;--> statement-breakpoint
ALTER TABLE `trackers` ADD `units_before` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `trackers` ADD `finished` text;