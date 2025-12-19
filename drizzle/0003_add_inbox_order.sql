ALTER TABLE `task` ADD COLUMN `inbox_order` integer;

-- Seed inbox order for existing inbox tasks (undated + untimed).
-- Use created_at as a stable initial ordering value.
UPDATE `task`
SET `inbox_order` = `created_at`
WHERE `inbox_order` IS NULL AND `due_day` IS NULL AND `due_time` IS NULL;

