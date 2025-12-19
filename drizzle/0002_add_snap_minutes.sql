ALTER TABLE `app_state` ADD COLUMN `snap_minutes` integer NOT NULL DEFAULT 5;
UPDATE `app_state` SET `snap_minutes` = 5 WHERE `snap_minutes` IS NULL;

