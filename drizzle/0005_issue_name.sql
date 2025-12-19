ALTER TABLE `issue` ADD COLUMN `name` text NOT NULL DEFAULT '';
--> statement-breakpoint
UPDATE `issue`
SET `name` = CASE
	WHEN `name` = '' THEN substr(`body_md`, 1, 80)
	ELSE `name`
END;
