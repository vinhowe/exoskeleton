import { sqliteTable, integer, text } from "drizzle-orm/sqlite-core";
import { relations } from "drizzle-orm";

export const task = sqliteTable("task", {
	id: text("id").primaryKey(),
	title: text("title").notNull(),
	status: text("status").notNull(),
	createdAt: integer("created_at").notNull(),
	archivedAt: integer("archived_at"),
	finishedAt: integer("finished_at"),
	dueDay: text("due_day"),
	dueTime: integer("due_time"),
	inboxOrder: integer("inbox_order"),
});

export const event = sqliteTable("event", {
	id: text("id").primaryKey(),
	title: text("title").notNull(),
	day: text("day").notNull(),
	startAt: integer("start_at").notNull(),
	endAt: integer("end_at").notNull(),
	completedAt: integer("completed_at"),
});

export const taskEstimate = sqliteTable("task_estimate", {
	id: integer("id").primaryKey({ autoIncrement: true }),
	taskId: text("task_id")
		.notNull()
		.references(() => task.id),
	minutes: integer("minutes").notNull(),
	at: integer("at").notNull(),
});

// App state singleton (single row table)
export const appState = sqliteTable("app_state", {
	id: integer("id").primaryKey().default(1),
	lastRecordedTaskId: text("last_recorded_task_id").references(() => task.id),
	nextTaskNumber: integer("next_task_number").notNull().default(1),
	nextEventNumber: integer("next_event_number").notNull().default(1),
	snapMinutes: integer("snap_minutes").notNull().default(5),
	iterationLengthWeeks: integer("iteration_length_weeks").notNull().default(2),
	nextIterationReviewAt: integer("next_iteration_review_at"),
	dailyCheckinHour: integer("daily_checkin_hour").notNull().default(8),
	iterationReviewHour: integer("iteration_review_hour").notNull().default(8),
});

export const timeBlock = sqliteTable("time_block", {
	id: text("id").primaryKey(),
	taskId: text("task_id").references(() => task.id),
	name: text("name"),
	startAt: integer("start_at").notNull(),
	endAt: integer("end_at"),
});

export const plannedBlock = sqliteTable("planned_block", {
	id: text("id").primaryKey(),
	taskId: text("task_id").references(() => task.id),
	title: text("title"),
	day: text("day").notNull(),
	startAt: integer("start_at").notNull(),
	endAt: integer("end_at").notNull(),
});

export const efficiencyBlock = sqliteTable("efficiency_block", {
	id: text("id").primaryKey(),
	taskId: text("task_id").references(() => task.id),
	day: text("day").notNull(),
	startAt: integer("start_at").notNull(),
	endAt: integer("end_at").notNull(),
	targetPercent: integer("target_percent").notNull(),
});

export const note = sqliteTable("note", {
	id: integer("id").primaryKey(),
	forId: text("for_id"),
	at: integer("at").notNull(),
	contentMd: text("content_md").notNull(),
});

export const issue = sqliteTable("issue", {
	id: text("id").primaryKey(),
	status: text("status").notNull(), // open | closed
	name: text("name").notNull(),
	bodyMd: text("body_md").notNull(),
	createdAt: integer("created_at").notNull(),
	updatedAt: integer("updated_at").notNull(),
	closedAt: integer("closed_at"),
	deletedAt: integer("deleted_at"),
	sortOrder: integer("sort_order").notNull(),
});

export const issueComment = sqliteTable("issue_comment", {
	id: text("id").primaryKey(),
	issueId: text("issue_id")
		.notNull()
		.references(() => issue.id),
	bodyMd: text("body_md").notNull(),
	createdAt: integer("created_at").notNull(),
	updatedAt: integer("updated_at").notNull(),
	deletedAt: integer("deleted_at"),
});

export const experiment = sqliteTable("experiment", {
	id: text("id").primaryKey(),
	status: text("status").notNull(), // active | closed | graduated
	title: text("title").notNull(),
	bodyMdCurrent: text("body_md_current").notNull(),
	createdAt: integer("created_at").notNull(),
	updatedAt: integer("updated_at").notNull(),
	plannedGraduationAt: integer("planned_graduation_at").notNull(),
	closedAt: integer("closed_at"),
	graduatedAt: integer("graduated_at"),
});

export const experimentRevision = sqliteTable("experiment_revision", {
	id: text("id").primaryKey(),
	experimentId: text("experiment_id")
		.notNull()
		.references(() => experiment.id),
	bodyMd: text("body_md").notNull(),
	createdAt: integer("created_at").notNull(),
	source: text("source").notNull(), // checkin | manual
});

export const commitment = sqliteTable("commitment", {
	id: text("id").primaryKey(),
	status: text("status").notNull(), // active | ended
	title: text("title").notNull(),
	bodyMdCurrent: text("body_md_current").notNull(),
	createdAt: integer("created_at").notNull(),
	updatedAt: integer("updated_at").notNull(),
	endedAt: integer("ended_at"),
	originExperimentId: text("origin_experiment_id").references(
		() => experiment.id
	),
});

export const dailyCheckin = sqliteTable("daily_checkin", {
	day: text("day").primaryKey(), // YYYY-MM-DD
	createdAt: integer("created_at").notNull(),
	completedAt: integer("completed_at"),
	reflectionMd: text("reflection_md").notNull(),
});

export const iterationReview = sqliteTable("iteration_review", {
	iterationEndAt: integer("iteration_end_at").primaryKey(),
	createdAt: integer("created_at").notNull(),
	completedAt: integer("completed_at"),
	reviewMd: text("review_md").notNull(),
});

export const taskRelations = relations(task, ({ many }) => ({
	timeBlocks: many(timeBlock),
	plannedBlocks: many(plannedBlock),
	estimates: many(taskEstimate),
}));

export const timeBlockRelations = relations(timeBlock, ({ one }) => ({
	task: one(task, {
		fields: [timeBlock.taskId],
		references: [task.id],
	}),
}));

export const plannedBlockRelations = relations(plannedBlock, ({ one }) => ({
	task: one(task, {
		fields: [plannedBlock.taskId],
		references: [task.id],
	}),
}));

export const efficiencyBlockRelations = relations(efficiencyBlock, ({ one }) => ({
	task: one(task, {
		fields: [efficiencyBlock.taskId],
		references: [task.id],
	}),
}));

export const issueRelations = relations(issue, ({ many }) => ({
	comments: many(issueComment),
}));

export const issueCommentRelations = relations(issueComment, ({ one }) => ({
	issue: one(issue, {
		fields: [issueComment.issueId],
		references: [issue.id],
	}),
}));

export const experimentRelations = relations(experiment, ({ many }) => ({
	revisions: many(experimentRevision),
}));

export const experimentRevisionRelations = relations(
	experimentRevision,
	({ one }) => ({
		experiment: one(experiment, {
			fields: [experimentRevision.experimentId],
			references: [experiment.id],
		}),
	})
);
