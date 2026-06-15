CREATE TABLE `kanji` (
	`literal` text PRIMARY KEY NOT NULL,
	`strokes` integer,
	`jlpt` text NOT NULL,
	`grade` integer,
	`is_jouyou` integer DEFAULT false NOT NULL,
	`meanings` text DEFAULT '[]' NOT NULL,
	`kun_readings` text DEFAULT '[]' NOT NULL,
	`on_readings` text DEFAULT '[]' NOT NULL,
	`nanori` text,
	`details_url` text,
	`source_page` integer,
	`info_raw` text
);
--> statement-breakpoint
CREATE TABLE `scrape_meta` (
	`set` text PRIMARY KEY NOT NULL,
	`reported_count` integer,
	`ingested_count` integer,
	`last_page` integer,
	`scraped_at` text
);
--> statement-breakpoint
CREATE TABLE `words` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`slug` text NOT NULL,
	`reading` text,
	`jmdict_id` integer,
	`is_common` integer DEFAULT false NOT NULL,
	`jlpt` text NOT NULL,
	`wanikani_levels` text,
	`primary_meaning` text,
	`senses` text DEFAULT '[]' NOT NULL,
	`other_forms` text,
	`notes` text,
	`audio` text,
	`details_url` text,
	`source_page` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `words_jmdict_id_unique` ON `words` (`jmdict_id`);