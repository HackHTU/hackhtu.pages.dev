CREATE TABLE `captcha_challenges` (
	`id` text PRIMARY KEY NOT NULL,
	`action` text NOT NULL,
	`client_ip` text NOT NULL,
	`answer` text,
	`expires_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_captcha_expires` ON `captcha_challenges` (`expires_at`);