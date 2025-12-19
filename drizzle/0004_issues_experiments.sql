CREATE TABLE `experiment` (
	`id` text PRIMARY KEY NOT NULL,
	`status` text NOT NULL,
	`body_md_current` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`planned_graduation_at` integer NOT NULL,
	`closed_at` integer,
	`graduated_at` integer
);
--> statement-breakpoint
CREATE TABLE `commitment` (
	`id` text PRIMARY KEY NOT NULL,
	`status` text NOT NULL,
	`body_md_current` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`ended_at` integer,
	`origin_experiment_id` text,
	FOREIGN KEY (`origin_experiment_id`) REFERENCES `experiment`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `experiment_revision` (
	`id` text PRIMARY KEY NOT NULL,
	`experiment_id` text NOT NULL,
	`body_md` text NOT NULL,
	`created_at` integer NOT NULL,
	`source` text NOT NULL,
	FOREIGN KEY (`experiment_id`) REFERENCES `experiment`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `issue` (
	`id` text PRIMARY KEY NOT NULL,
	`status` text NOT NULL,
	`body_md` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`closed_at` integer,
	`deleted_at` integer,
	`sort_order` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `issue_comment` (
	`id` text PRIMARY KEY NOT NULL,
	`issue_id` text NOT NULL,
	`body_md` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer,
	FOREIGN KEY (`issue_id`) REFERENCES `issue`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `daily_checkin` (
	`day` text PRIMARY KEY NOT NULL,
	`created_at` integer NOT NULL,
	`completed_at` integer,
	`reflection_md` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `iteration_review` (
	`iteration_end_at` integer PRIMARY KEY NOT NULL,
	`created_at` integer NOT NULL,
	`completed_at` integer,
	`review_md` text NOT NULL
);
--> statement-breakpoint
ALTER TABLE `app_state` ADD COLUMN `iteration_length_weeks` integer NOT NULL DEFAULT 2;
UPDATE `app_state` SET `iteration_length_weeks` = 2 WHERE `iteration_length_weeks` IS NULL;
--> statement-breakpoint
ALTER TABLE `app_state` ADD COLUMN `next_iteration_review_at` integer;
--> statement-breakpoint
ALTER TABLE `app_state` ADD COLUMN `daily_checkin_hour` integer NOT NULL DEFAULT 8;
UPDATE `app_state` SET `daily_checkin_hour` = 8 WHERE `daily_checkin_hour` IS NULL;
--> statement-breakpoint
ALTER TABLE `app_state` ADD COLUMN `iteration_review_hour` integer NOT NULL DEFAULT 8;
UPDATE `app_state` SET `iteration_review_hour` = 8 WHERE `iteration_review_hour` IS NULL;


