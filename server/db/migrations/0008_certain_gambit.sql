ALTER TABLE `entries` ADD `minutes` real;--> statement-breakpoint
UPDATE `entries` SET `minutes` = `value` * (
  SELECT CASE WHEN t.`minutes_per_unit` IS NOT NULL THEN t.`minutes_per_unit`
              WHEN lower(trim(t.`unit`)) IN ('minutes','minute','min','mins') THEN 1 END
  FROM `trackers` t WHERE t.`id` = `entries`.`tracker_id`)
WHERE `minutes` IS NULL AND `tracker_id` IN
  (SELECT `id` FROM `trackers` WHERE `kind` = 'quantity' AND `total_units` IS NOT NULL);
