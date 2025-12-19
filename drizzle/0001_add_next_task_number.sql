ALTER TABLE `app_state` ADD COLUMN `next_task_number` integer NOT NULL DEFAULT 1;
UPDATE `app_state` SET `next_task_number` = 1 WHERE `next_task_number` IS NULL;

