CREATE TABLE `app_state` (
	`id` integer PRIMARY KEY DEFAULT 1 NOT NULL,
	`last_recorded_task_id` text,
	FOREIGN KEY (`last_recorded_task_id`) REFERENCES `task`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `note` (
	`id` integer PRIMARY KEY NOT NULL,
	`for_id` text,
	`at` integer NOT NULL,
	`content_md` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `planned_block` (
	`id` text PRIMARY KEY NOT NULL,
	`task_id` text,
	`day` text NOT NULL,
	`start_at` integer NOT NULL,
	`end_at` integer NOT NULL,
	FOREIGN KEY (`task_id`) REFERENCES `task`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `task` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`status` text NOT NULL,
	`created_at` integer NOT NULL,
	`archived_at` integer,
	`finished_at` integer,
	`due_day` text,
	`due_time` integer,
	`fixed_duration` integer
);
--> statement-breakpoint
CREATE TABLE `task_estimate` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`task_id` text NOT NULL,
	`minutes` integer NOT NULL,
	`at` integer NOT NULL,
	FOREIGN KEY (`task_id`) REFERENCES `task`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `time_block` (
	`id` text PRIMARY KEY NOT NULL,
	`task_id` text,
	`name` text,
	`start_at` integer NOT NULL,
	`end_at` integer,
	FOREIGN KEY (`task_id`) REFERENCES `task`(`id`) ON UPDATE no action ON DELETE no action
);
