CREATE TABLE `moderation_audits` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`chat_id` integer NOT NULL,
	`message_id` integer NOT NULL,
	`user_id` integer,
	`candidate` text NOT NULL,
	`context` text NOT NULL,
	`decision` text NOT NULL,
	`source` text NOT NULL,
	`model` text,
	`probability` real,
	`prompt_version` text NOT NULL,
	`label` text,
	`reviewed_by` integer,
	`reviewed_at` integer,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_moderation_audits_message` ON `moderation_audits` (`chat_id`,`message_id`);--> statement-breakpoint
CREATE INDEX `idx_moderation_audits_review` ON `moderation_audits` (`chat_id`,`label`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_moderation_audits_created` ON `moderation_audits` (`created_at`);