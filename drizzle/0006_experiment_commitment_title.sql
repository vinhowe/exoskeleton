ALTER TABLE `experiment` ADD COLUMN `title` text NOT NULL DEFAULT '';
--> statement-breakpoint
UPDATE `experiment`
SET `title` = CASE
	WHEN `title` = '' THEN substr(`body_md_current`, 1, 80)
	ELSE `title`
END;
--> statement-breakpoint
ALTER TABLE `commitment` ADD COLUMN `title` text NOT NULL DEFAULT '';
--> statement-breakpoint
UPDATE `commitment`
SET `title` = CASE
	WHEN `title` = '' THEN substr(`body_md_current`, 1, 80)
	ELSE `title`
END;
