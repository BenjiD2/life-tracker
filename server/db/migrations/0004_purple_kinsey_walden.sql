PRAGMA foreign_keys=OFF;--> statement-breakpoint
-- Books are always given a start date now; fill any old gap from the first logged page, then the finish date.
CREATE TABLE `__new_books` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`title` text NOT NULL,
	`author` text NOT NULL,
	`total_pages` integer NOT NULL,
	`start_page` integer DEFAULT 0 NOT NULL,
	`status` text NOT NULL,
	`topic` text,
	`started` text NOT NULL,
	`finished` text
);
--> statement-breakpoint
INSERT INTO `__new_books`("id", "title", "author", "total_pages", "start_page", "status", "topic", "started", "finished") SELECT "id", "title", "author", "total_pages", "start_page", "status", "topic", COALESCE("started", (SELECT MIN("date") FROM `reading_log` WHERE "book_id" = `books`."id"), "finished", date('now', 'localtime')), "finished" FROM `books`;--> statement-breakpoint
DROP TABLE `books`;--> statement-breakpoint
ALTER TABLE `__new_books` RENAME TO `books`;--> statement-breakpoint
PRAGMA foreign_keys=ON;