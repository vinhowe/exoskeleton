CREATE TABLE `efficiency_block` (
	`id` text PRIMARY KEY NOT NULL,
	`task_id` text,
	`day` text NOT NULL,
	`start_at` integer NOT NULL,
	`end_at` integer NOT NULL,
	`target_percent` integer NOT NULL,
	FOREIGN KEY (`task_id`) REFERENCES `task`(`id`) ON UPDATE no action ON DELETE no action
);


