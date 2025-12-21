import {
	and,
	asc,
	desc,
	eq,
	inArray,
	isNotNull,
	isNull,
	lte,
	sql,
} from "drizzle-orm";
import type { SQLocalDrizzle } from "sqlocal/drizzle";
import { getDbClient, type DbClient } from "$lib/db/client";
import {
	task,
	taskEstimate,
	timeBlock,
	plannedBlock,
	efficiencyBlock,
	event,
	appState,
	issue,
	issueComment,
	experiment,
	experimentRevision,
	commitment,
	dailyCheckin,
	iterationReview,
} from "$lib/schema";
import type {
	AppState,
	Commitment,
	CommitmentStatus,
	DataLayer,
	DailyCheckin,
	Experiment,
	ExperimentRevision,
	ExperimentRevisionSource,
	ExperimentStatus,
	EventRecord,
	Issue,
	IssueComment,
	IssueStatus,
	IterationReview,
	PlannedBlockRecord,
	EfficiencyBlockRecord,
	Task,
	TaskEstimate,
	TimeBlockRecord,
} from "$lib/types";

type Tx = Parameters<Parameters<SQLocalDrizzle["transaction"]>[0]>[0];

class DataLayerImpl implements DataLayer {
	private clientPromise: Promise<DbClient>;

	constructor(databaseName?: string) {
		this.clientPromise = getDbClient(databaseName);
	}

	async init(): Promise<void> {
		await this.clientPromise;
	}

	private async getLatestEstimates(db: DbClient["db"]) {
		const rows = await db
			.select()
			.from(taskEstimate)
			.orderBy(asc(taskEstimate.at));
		const latest = new Map<string, { minutes: number; at: number }>();
		for (const est of rows) {
			const current = latest.get(est.taskId);
			if (!current || est.at > current.at) {
				latest.set(est.taskId, { minutes: est.minutes, at: est.at });
			}
		}
		return latest;
	}

	private normalizeTaskRow(
		row: typeof task.$inferSelect,
		latestEstimateMinutes: number | null
	): Task {
		return {
			id: row.id,
			title: row.title,
			status: row.status,
			createdAt: row.createdAt,
			archivedAt: row.archivedAt ?? null,
			finishedAt: row.finishedAt ?? null,
			dueDay: row.dueDay ?? null,
			dueTime: row.dueTime ?? null,
			inboxOrder: row.inboxOrder ?? null,
			latestEstimateMinutes,
		};
	}

	private normalizeEventRow(row: typeof event.$inferSelect): EventRecord {
		return {
			id: row.id,
			title: row.title,
			day: row.day,
			startAt: row.startAt,
			endAt: row.endAt,
			completedAt: row.completedAt ?? null,
		};
	}

	private computeDefaultNextIterationReviewAt(
		nowMs: number,
		hourLocal: number
	): number {
		const now = new Date(nowMs);
		const target = new Date(nowMs);
		target.setHours(hourLocal, 0, 0, 0);

		// Sunday == 0
		const todayIsSunday = now.getDay() === 0;
		if (todayIsSunday && nowMs < target.getTime()) return target.getTime();

		const daysUntilSunday = (7 - now.getDay()) % 7 || 7;
		target.setDate(target.getDate() + daysUntilSunday);
		target.setHours(hourLocal, 0, 0, 0);
		return target.getTime();
	}

	private normalizeIssueRow(row: typeof issue.$inferSelect): Issue {
		return {
			id: row.id,
			status: row.status as IssueStatus,
			name: row.name,
			bodyMd: row.bodyMd,
			createdAt: row.createdAt,
			updatedAt: row.updatedAt,
			closedAt: row.closedAt ?? null,
			deletedAt: row.deletedAt ?? null,
			sortOrder: row.sortOrder,
		};
	}

	private normalizeIssueCommentRow(
		row: typeof issueComment.$inferSelect
	): IssueComment {
		return {
			id: row.id,
			issueId: row.issueId,
			bodyMd: row.bodyMd,
			createdAt: row.createdAt,
			updatedAt: row.updatedAt,
			deletedAt: row.deletedAt ?? null,
		};
	}

	private normalizeExperimentRow(
		row: typeof experiment.$inferSelect
	): Experiment {
		return {
			id: row.id,
			status: row.status as ExperimentStatus,
			title: row.title,
			bodyMdCurrent: row.bodyMdCurrent,
			createdAt: row.createdAt,
			updatedAt: row.updatedAt,
			plannedGraduationAt: row.plannedGraduationAt,
			closedAt: row.closedAt ?? null,
			graduatedAt: row.graduatedAt ?? null,
		};
	}

	private normalizeExperimentRevisionRow(
		row: typeof experimentRevision.$inferSelect
	): ExperimentRevision {
		return {
			id: row.id,
			experimentId: row.experimentId,
			bodyMd: row.bodyMd,
			createdAt: row.createdAt,
			source: row.source as ExperimentRevisionSource,
		};
	}

	private normalizeCommitmentRow(
		row: typeof commitment.$inferSelect
	): Commitment {
		return {
			id: row.id,
			status: row.status as CommitmentStatus,
			title: row.title,
			bodyMdCurrent: row.bodyMdCurrent,
			createdAt: row.createdAt,
			updatedAt: row.updatedAt,
			endedAt: row.endedAt ?? null,
			originExperimentId: row.originExperimentId ?? null,
		};
	}

	private normalizeDailyCheckinRow(
		row: typeof dailyCheckin.$inferSelect
	): DailyCheckin {
		return {
			day: row.day,
			createdAt: row.createdAt,
			completedAt: row.completedAt ?? null,
			reflectionMd: row.reflectionMd,
		};
	}

	private normalizeIterationReviewRow(
		row: typeof iterationReview.$inferSelect
	): IterationReview {
		return {
			iterationEndAt: row.iterationEndAt,
			createdAt: row.createdAt,
			completedAt: row.completedAt ?? null,
			reviewMd: row.reviewMd,
		};
	}

	async getTasks(): Promise<Task[]> {
		const { db } = await this.clientPromise;
		const latestEstimateByTask = await this.getLatestEstimates(db);
		const rows = await db
			.select()
			.from(task)
			.where(isNull(task.archivedAt))
			.orderBy(asc(task.createdAt));
		return rows.map((r) =>
			this.normalizeTaskRow(r, latestEstimateByTask.get(r.id)?.minutes ?? null)
		);
	}

	async getEvents(days: string[]): Promise<EventRecord[]> {
		if (days.length === 0) return [];
		const { db } = await this.clientPromise;
		const rows = await db
			.select()
			.from(event)
			.where(inArray(event.day, days))
			.orderBy(asc(event.startAt));
		return rows.map((r) => this.normalizeEventRow(r));
	}

	async createTask(input: {
		id: string;
		title: string;
		status?: string;
		createdAt?: number;
		dueDay?: string | null;
		dueTime?: number | null;
		inboxOrder?: number | null;
		finishedAt?: number | null;
		archivedAt?: number | null;
	}): Promise<Task> {
		const { db } = await this.clientPromise;

		const dueDay = input.dueDay ?? null;
		const dueTime = input.dueTime ?? null;
		const isInbox = dueDay === null && dueTime === null;

		let inboxOrder: number | null =
			input.inboxOrder !== undefined ? input.inboxOrder : null;

		if (inboxOrder === null && isInbox) {
			const rows = await db
				.select({
					max: sql<number | null>`max(${task.inboxOrder})`,
				})
				.from(task)
				.where(and(isNull(task.dueDay), isNull(task.dueTime)));
			const currentMax = rows[0]?.max ?? 0;
			inboxOrder = currentMax + 1;
		}

		const row = {
			id: input.id,
			title: input.title,
			status: input.status ?? "active",
			createdAt: input.createdAt ?? Date.now(),
			archivedAt: input.archivedAt ?? null,
			finishedAt: input.finishedAt ?? null,
			dueDay,
			dueTime,
			inboxOrder,
		};
		await db.insert(task).values(row);
		return this.normalizeTaskRow(row, null);
	}

	async renameTask(id: string, title: string): Promise<void> {
		const { db } = await this.clientPromise;
		const [existing] = await db
			.select({ id: task.id })
			.from(task)
			.where(eq(task.id, id));
		if (!existing) throw new Error(`Task ${id} not found`);
		await db.update(task).set({ title }).where(eq(task.id, id));
	}

	async updateTask(
		id: string,
		updates: {
			status?: string;
			dueDay?: string | null;
			dueTime?: number | null;
			inboxOrder?: number | null;
			finishedAt?: number | null;
			archivedAt?: number | null;
		}
	): Promise<void> {
		const { db } = await this.clientPromise;
		const next: Partial<typeof task.$inferInsert> = {};
		if (updates.status !== undefined) next.status = updates.status;
		if (updates.dueDay !== undefined) next.dueDay = updates.dueDay;
		if (updates.dueTime !== undefined) next.dueTime = updates.dueTime;
		if (updates.inboxOrder !== undefined) next.inboxOrder = updates.inboxOrder;
		if (updates.finishedAt !== undefined) next.finishedAt = updates.finishedAt;
		if (updates.archivedAt !== undefined) next.archivedAt = updates.archivedAt;
		if (Object.keys(next).length === 0) return;
		const [existing] = await db
			.select({ id: task.id })
			.from(task)
			.where(eq(task.id, id));
		if (!existing) throw new Error(`Task ${id} not found`);
		await db.update(task).set(next).where(eq(task.id, id));
	}

	async deleteTask(id: string): Promise<void> {
		const { db, transaction } = await this.clientPromise;
		await transaction(async (tx) => {
			const existing = await tx.query(
				db.select().from(task).where(eq(task.id, id))
			);
			if (!existing.length) throw new Error(`Task ${id} not found`);

			await tx.query(
				db.delete(plannedBlock).where(eq(plannedBlock.taskId, id))
			);
			await tx.query(
				db.delete(efficiencyBlock).where(eq(efficiencyBlock.taskId, id))
			);
			await tx.query(db.delete(timeBlock).where(eq(timeBlock.taskId, id)));
			await tx.query(
				db.delete(taskEstimate).where(eq(taskEstimate.taskId, id))
			);
			await tx.query(
				db
					.update(appState)
					.set({ lastRecordedTaskId: null })
					.where(eq(appState.lastRecordedTaskId, id))
			);
			await tx.query(db.delete(task).where(eq(task.id, id)));
		});
	}

	async getTaskEstimates(taskIds?: string[]): Promise<TaskEstimate[]> {
		const { db } = await this.clientPromise;
		const rows =
			taskIds && taskIds.length > 0
				? await db
						.select()
						.from(taskEstimate)
						.where(inArray(taskEstimate.taskId, taskIds))
						.orderBy(asc(taskEstimate.at))
				: await db.select().from(taskEstimate).orderBy(asc(taskEstimate.at));
		return rows.map((r) => ({ ...r }));
	}

	async createTaskEstimate(
		taskId: string,
		minutes: number,
		atMs?: number
	): Promise<void> {
		const { db } = await this.clientPromise;
		const [existing] = await db
			.select({ id: task.id })
			.from(task)
			.where(eq(task.id, taskId));
		if (!existing) throw new Error(`Task ${taskId} not found`);
		await db.insert(taskEstimate).values({
			taskId,
			minutes,
			at: atMs ?? Date.now(),
		});
	}

	async getTimeBlocks(
		startMs: number,
		endMs: number
	): Promise<TimeBlockRecord[]> {
		const { db } = await this.clientPromise;
		const rows = await db
			.select()
			.from(timeBlock)
			.where(
				and(
					lte(timeBlock.startAt, endMs),
					sql`(${timeBlock.endAt} IS NULL OR ${timeBlock.endAt} >= ${startMs})`
				)
			)
			.orderBy(asc(timeBlock.startAt));
		return rows.map((r) => ({
			id: r.id,
			name: r.name ?? null,
			taskId: r.taskId ?? null,
			startAt: r.startAt,
			endAt: r.endAt,
		}));
	}

	async getTimeBlocksForTasks(taskIds: string[]): Promise<TimeBlockRecord[]> {
		if (taskIds.length === 0) return [];
		const { db } = await this.clientPromise;
		const rows = await db
			.select()
			.from(timeBlock)
			.where(
				and(isNotNull(timeBlock.taskId), inArray(timeBlock.taskId, taskIds))
			)
			.orderBy(asc(timeBlock.startAt));
		return rows.map((r) => ({
			id: r.id,
			name: r.name ?? null,
			taskId: r.taskId ?? null,
			startAt: r.startAt,
			endAt: r.endAt,
		}));
	}

	private async ensureTaskExists(tx: Tx, db: DbClient["db"], id: string) {
		const [existing] = await tx.query(
			db.select().from(task).where(eq(task.id, id))
		);
		if (!existing) throw new Error(`Task ${id} not found`);
	}

	async createTimeBlock(input: {
		id: string;
		taskId?: string | null;
		name?: string | null;
		startAt: number;
		endAt?: number | null;
	}): Promise<void> {
		const { db, transaction } = await this.clientPromise;
		await transaction(async (tx) => {
			const existing = await tx.query(
				db.select().from(timeBlock).where(eq(timeBlock.id, input.id))
			);
			if (existing.length) {
				throw new Error(`Time block ${input.id} already exists`);
			}
			if (input.taskId) {
				await this.ensureTaskExists(tx, db, input.taskId);
			}
			await tx.query(
				db.insert(timeBlock).values({
					id: input.id,
					taskId: input.taskId ?? null,
					name: input.name ?? null,
					startAt: input.startAt,
					endAt: input.endAt ?? null,
				})
			);
		});
	}

	async stopTimeBlock(id: string, endAt: number): Promise<void> {
		const { db, transaction } = await this.clientPromise;
		await transaction(async (tx) => {
			const [existing] = await tx.query(
				db.select().from(timeBlock).where(eq(timeBlock.id, id))
			);
			if (!existing) throw new Error(`Time block ${id} not found`);
			if (existing.endAt !== null) {
				throw new Error(`Time block ${id} already stopped`);
			}
			await tx.query(
				db.update(timeBlock).set({ endAt }).where(eq(timeBlock.id, id))
			);
		});
	}

	async updateTimeBlock(
		id: string,
		updates: {
			taskId?: string | null;
			name?: string | null;
			startAt?: number;
			endAt?: number | null;
		}
	): Promise<void> {
		const { db, transaction } = await this.clientPromise;
		await transaction(async (tx) => {
			const [existing] = await tx.query(
				db.select().from(timeBlock).where(eq(timeBlock.id, id))
			);
			if (!existing) throw new Error(`Time block ${id} not found`);
			if (updates.taskId !== undefined && updates.taskId !== null) {
				await this.ensureTaskExists(tx, db, updates.taskId);
			}
			const next: Partial<typeof timeBlock.$inferInsert> = {};
			if (updates.taskId !== undefined) next.taskId = updates.taskId;
			if (updates.name !== undefined) next.name = updates.name;
			if (updates.startAt !== undefined) next.startAt = updates.startAt;
			if (updates.endAt !== undefined) next.endAt = updates.endAt;
			if (Object.keys(next).length === 0) return;
			await tx.query(
				db.update(timeBlock).set(next).where(eq(timeBlock.id, id))
			);
		});
	}

	async deleteTimeBlock(id: string): Promise<void> {
		const { db } = await this.clientPromise;
		const [existing] = await db
			.select({ id: timeBlock.id })
			.from(timeBlock)
			.where(eq(timeBlock.id, id));
		if (!existing) throw new Error(`Time block ${id} not found`);
		await db.delete(timeBlock).where(eq(timeBlock.id, id));
	}

	async getPlannedBlocks(days: string[]): Promise<PlannedBlockRecord[]> {
		if (days.length === 0) return [];
		const { db } = await this.clientPromise;
		const rows = await db
			.select()
			.from(plannedBlock)
			.where(inArray(plannedBlock.day, days))
			.orderBy(asc(plannedBlock.startAt));
		return rows.map((r) => ({
			id: r.id,
			taskId: r.taskId ?? null,
			title: r.title ?? null,
			day: r.day,
			startAt: r.startAt,
			endAt: r.endAt,
		}));
	}

	async getPlannedBlocksForTasks(
		taskIds: string[]
	): Promise<PlannedBlockRecord[]> {
		if (taskIds.length === 0) return [];
		const { db } = await this.clientPromise;
		const rows = await db
			.select()
			.from(plannedBlock)
			.where(
				and(
					isNotNull(plannedBlock.taskId),
					inArray(plannedBlock.taskId, taskIds)
				)
			)
			.orderBy(asc(plannedBlock.startAt));
		return rows.map((r) => ({
			id: r.id,
			taskId: r.taskId ?? null,
			title: r.title ?? null,
			day: r.day,
			startAt: r.startAt,
			endAt: r.endAt,
		}));
	}

	async createPlannedBlock(input: {
		id: string;
		taskId?: string | null;
		title?: string | null;
		day: string;
		startAt: number;
		endAt: number;
	}): Promise<void> {
		const { db, transaction } = await this.clientPromise;
		await transaction(async (tx) => {
			const existing = await tx.query(
				db.select().from(plannedBlock).where(eq(plannedBlock.id, input.id))
			);
			if (existing.length) {
				throw new Error(`Planned block ${input.id} already exists`);
			}
			if (input.taskId) {
				await this.ensureTaskExists(tx, db, input.taskId);
			}
			await tx.query(
				db.insert(plannedBlock).values({
					id: input.id,
					taskId: input.taskId ?? null,
					title: input.title ?? null,
					day: input.day,
					startAt: input.startAt,
					endAt: input.endAt,
				})
			);
		});
	}

	async updatePlannedBlock(
		id: string,
		updates: {
			taskId?: string | null;
			title?: string | null;
			day?: string;
			startAt?: number;
			endAt?: number;
		}
	): Promise<void> {
		const { db, transaction } = await this.clientPromise;
		await transaction(async (tx) => {
			const [existing] = await tx.query(
				db.select().from(plannedBlock).where(eq(plannedBlock.id, id))
			);
			if (!existing) throw new Error(`Planned block ${id} not found`);
			if (updates.taskId !== undefined && updates.taskId !== null) {
				await this.ensureTaskExists(tx, db, updates.taskId);
			}
			const next: Partial<typeof plannedBlock.$inferInsert> = {};
			if (updates.taskId !== undefined) next.taskId = updates.taskId;
			if (updates.title !== undefined) next.title = updates.title;
			if (updates.day !== undefined) next.day = updates.day;
			if (updates.startAt !== undefined) next.startAt = updates.startAt;
			if (updates.endAt !== undefined) next.endAt = updates.endAt;
			if (Object.keys(next).length === 0) return;
			await tx.query(
				db.update(plannedBlock).set(next).where(eq(plannedBlock.id, id))
			);
		});
	}

	async deletePlannedBlock(id: string): Promise<void> {
		const { db } = await this.clientPromise;
		const [existing] = await db
			.select({ id: plannedBlock.id })
			.from(plannedBlock)
			.where(eq(plannedBlock.id, id));
		if (!existing) throw new Error(`Planned block ${id} not found`);
		await db.delete(plannedBlock).where(eq(plannedBlock.id, id));
	}

	async getEfficiencyBlocks(days: string[]): Promise<EfficiencyBlockRecord[]> {
		if (days.length === 0) return [];
		const { db } = await this.clientPromise;
		const rows = await db
			.select()
			.from(efficiencyBlock)
			.where(inArray(efficiencyBlock.day, days))
			.orderBy(asc(efficiencyBlock.startAt));
		return rows.map((r) => ({
			id: r.id,
			taskId: r.taskId ?? null,
			day: r.day,
			startAt: r.startAt,
			endAt: r.endAt,
			targetPercent: r.targetPercent,
		}));
	}

	async createEfficiencyBlock(input: {
		id: string;
		taskId?: string | null;
		day: string;
		startAt: number;
		endAt: number;
		targetPercent: number;
	}): Promise<void> {
		const { db, transaction } = await this.clientPromise;
		await transaction(async (tx) => {
			const existing = await tx.query(
				db
					.select()
					.from(efficiencyBlock)
					.where(eq(efficiencyBlock.id, input.id))
			);
			if (existing.length) {
				throw new Error(`Efficiency block ${input.id} already exists`);
			}
			if (input.taskId) {
				await this.ensureTaskExists(tx, db, input.taskId);
			}
			const targetPercent = Math.max(1, Math.min(100, input.targetPercent));
			await tx.query(
				db.insert(efficiencyBlock).values({
					id: input.id,
					taskId: input.taskId ?? null,
					day: input.day,
					startAt: input.startAt,
					endAt: input.endAt,
					targetPercent,
				})
			);
		});
	}

	async updateEfficiencyBlock(
		id: string,
		updates: {
			taskId?: string | null;
			day?: string;
			startAt?: number;
			endAt?: number;
			targetPercent?: number;
		}
	): Promise<void> {
		const { db, transaction } = await this.clientPromise;
		await transaction(async (tx) => {
			const [existing] = await tx.query(
				db.select().from(efficiencyBlock).where(eq(efficiencyBlock.id, id))
			);
			if (!existing) throw new Error(`Efficiency block ${id} not found`);
			if (updates.taskId !== undefined && updates.taskId !== null) {
				await this.ensureTaskExists(tx, db, updates.taskId);
			}
			const next: Partial<typeof efficiencyBlock.$inferInsert> = {};
			if (updates.taskId !== undefined) next.taskId = updates.taskId;
			if (updates.day !== undefined) next.day = updates.day;
			if (updates.startAt !== undefined) next.startAt = updates.startAt;
			if (updates.endAt !== undefined) next.endAt = updates.endAt;
			if (updates.targetPercent !== undefined) {
				next.targetPercent = Math.max(1, Math.min(100, updates.targetPercent));
			}
			if (Object.keys(next).length === 0) return;
			await tx.query(
				db.update(efficiencyBlock).set(next).where(eq(efficiencyBlock.id, id))
			);
		});
	}

	async deleteEfficiencyBlock(id: string): Promise<void> {
		const { db } = await this.clientPromise;
		const [existing] = await db
			.select({ id: efficiencyBlock.id })
			.from(efficiencyBlock)
			.where(eq(efficiencyBlock.id, id));
		if (!existing) throw new Error(`Efficiency block ${id} not found`);
		await db.delete(efficiencyBlock).where(eq(efficiencyBlock.id, id));
	}

	async getActiveRecording(): Promise<TimeBlockRecord | null> {
		const { db } = await this.clientPromise;
		const rows = await db
			.select()
			.from(timeBlock)
			.where(isNull(timeBlock.endAt))
			.orderBy(asc(timeBlock.startAt))
			.limit(1);
		if (rows.length === 0) return null;
		const r = rows[0];
		return {
			id: r.id,
			name: r.name ?? null,
			taskId: r.taskId ?? null,
			startAt: r.startAt,
			endAt: r.endAt,
		};
	}

	async getAppState(): Promise<AppState> {
		const { db } = await this.clientPromise;
		// Ensure the singleton row exists (race-safe on concurrent startup)
		await db.insert(appState).values({ id: 1 }).onConflictDoNothing();

		const rows = await db.select().from(appState).where(eq(appState.id, 1));
		if (rows.length === 0) throw new Error("Failed to initialize app_state");

		const row = rows[0];
		const dailyCheckinHour = row.dailyCheckinHour ?? 8;
		let nextIterationReviewAt = row.nextIterationReviewAt ?? null;
		if (nextIterationReviewAt === null) {
			nextIterationReviewAt = this.computeDefaultNextIterationReviewAt(
				Date.now(),
				row.iterationReviewHour ?? 8
			);
			await db
				.update(appState)
				.set({ nextIterationReviewAt })
				.where(eq(appState.id, 1));
		}
		return {
			lastRecordedTaskId: row.lastRecordedTaskId,
			nextTaskNumber: row.nextTaskNumber ?? 1,
			nextEventNumber: row.nextEventNumber ?? 1,
			snapMinutes: row.snapMinutes ?? 5,
			iterationLengthWeeks: row.iterationLengthWeeks ?? 2,
			nextIterationReviewAt,
			dailyCheckinHour,
			iterationReviewHour: row.iterationReviewHour ?? 8,
		};
	}

	async setIterationConfig(updates: {
		iterationLengthWeeks?: number;
		nextIterationReviewAt?: number | null;
		dailyCheckinHour?: number;
		iterationReviewHour?: number;
	}): Promise<void> {
		const { db } = await this.clientPromise;
		const next: Partial<typeof appState.$inferInsert> = {};
		if (updates.iterationLengthWeeks !== undefined)
			next.iterationLengthWeeks = updates.iterationLengthWeeks;
		if (updates.nextIterationReviewAt !== undefined)
			next.nextIterationReviewAt = updates.nextIterationReviewAt;
		if (updates.dailyCheckinHour !== undefined)
			next.dailyCheckinHour = updates.dailyCheckinHour;
		if (updates.iterationReviewHour !== undefined)
			next.iterationReviewHour = updates.iterationReviewHour;
		if (Object.keys(next).length === 0) return;

		await db.insert(appState).values({ id: 1 }).onConflictDoNothing();
		await db.update(appState).set(next).where(eq(appState.id, 1));
	}

	async setLastRecordedTaskId(taskId: string | null): Promise<void> {
		const { db } = await this.clientPromise;
		await db.insert(appState).values({ id: 1 }).onConflictDoNothing();
		await db
			.update(appState)
			.set({ lastRecordedTaskId: taskId })
			.where(eq(appState.id, 1));
	}

	async getNextTaskNumber(): Promise<number> {
		const { db, transaction } = await this.clientPromise;
		let nextNumber = 1;
		await transaction(async (tx) => {
			await tx.query(
				db.insert(appState).values({ id: 1 }).onConflictDoNothing()
			);
			const rows = await tx.query(
				db.select().from(appState).where(eq(appState.id, 1))
			);
			const current = rows[0].nextTaskNumber ?? 1;
			nextNumber = current;
			await tx.query(
				db
					.update(appState)
					.set({ nextTaskNumber: current + 1 })
					.where(eq(appState.id, 1))
			);
		});
		return nextNumber;
	}

	async getNextEventNumber(): Promise<number> {
		const { db, transaction } = await this.clientPromise;
		let nextNumber = 1;
		await transaction(async (tx) => {
			await tx.query(
				db.insert(appState).values({ id: 1 }).onConflictDoNothing()
			);
			const rows = await tx.query(
				db.select().from(appState).where(eq(appState.id, 1))
			);
			const current = rows[0].nextEventNumber ?? 1;
			nextNumber = current;
			await tx.query(
				db
					.update(appState)
					.set({ nextEventNumber: current + 1 })
					.where(eq(appState.id, 1))
			);
		});
		return nextNumber;
	}

	async setSnapMinutes(minutes: number): Promise<void> {
		const { db } = await this.clientPromise;
		await db.insert(appState).values({ id: 1 }).onConflictDoNothing();
		await db
			.update(appState)
			.set({ snapMinutes: minutes })
			.where(eq(appState.id, 1));
	}

	// -------------------------
	// Events
	// -------------------------
	async createEvent(input: {
		id: string;
		title: string;
		day: string;
		startAt: number;
		endAt: number;
		completedAt?: number | null;
	}): Promise<EventRecord> {
		const { db, transaction } = await this.clientPromise;
		await transaction(async (tx) => {
			const existing = await tx.query(
				db.select().from(event).where(eq(event.id, input.id))
			);
			if (existing.length) throw new Error(`Event ${input.id} already exists`);
			await tx.query(
				db.insert(event).values({
					id: input.id,
					title: input.title,
					day: input.day,
					startAt: input.startAt,
					endAt: input.endAt,
					completedAt: input.completedAt ?? null,
				})
			);
		});
		return this.normalizeEventRow({
			id: input.id,
			title: input.title,
			day: input.day,
			startAt: input.startAt,
			endAt: input.endAt,
			completedAt: input.completedAt ?? null,
		});
	}

	async updateEvent(
		id: string,
		updates: {
			title?: string;
			day?: string;
			startAt?: number;
			endAt?: number;
			completedAt?: number | null;
		}
	): Promise<void> {
		const { db, transaction } = await this.clientPromise;
		await transaction(async (tx) => {
			const [existing] = await tx.query(
				db.select().from(event).where(eq(event.id, id))
			);
			if (!existing) throw new Error(`Event ${id} not found`);
			const next: Partial<typeof event.$inferInsert> = {};
			if (updates.title !== undefined) next.title = updates.title;
			if (updates.day !== undefined) next.day = updates.day;
			if (updates.startAt !== undefined) next.startAt = updates.startAt;
			if (updates.endAt !== undefined) next.endAt = updates.endAt;
			if (updates.completedAt !== undefined)
				next.completedAt = updates.completedAt;
			if (Object.keys(next).length === 0) return;
			await tx.query(db.update(event).set(next).where(eq(event.id, id)));
		});
	}

	async deleteEvent(id: string): Promise<void> {
		const { db } = await this.clientPromise;
		const [existing] = await db
			.select({ id: event.id })
			.from(event)
			.where(eq(event.id, id));
		if (!existing) throw new Error(`Event ${id} not found`);
		await db.delete(event).where(eq(event.id, id));
	}

	// -------------------------
	// Issues
	// -------------------------
	async getIssues(options?: {
		includeClosed?: boolean;
		limit?: number;
	}): Promise<Issue[]> {
		const { db } = await this.clientPromise;
		const includeClosed = options?.includeClosed ?? false;
		const limit = options?.limit;

		const q = db
			.select()
			.from(issue)
			.where(
				includeClosed
					? isNull(issue.deletedAt)
					: and(isNull(issue.deletedAt), eq(issue.status, "open"))
			)
			.orderBy(asc(issue.sortOrder));

		const rows = typeof limit === "number" ? await q.limit(limit) : await q;
		return rows.map((r) => this.normalizeIssueRow(r));
	}

	async getIssue(id: string): Promise<Issue | null> {
		const { db } = await this.clientPromise;
		const rows = await db
			.select()
			.from(issue)
			.where(and(eq(issue.id, id), isNull(issue.deletedAt)))
			.limit(1);
		return rows.length ? this.normalizeIssueRow(rows[0]) : null;
	}

	async createIssue(input?: {
		id?: string;
		name?: string;
		bodyMd?: string;
	}): Promise<Issue> {
		const { db } = await this.clientPromise;
		const now = Date.now();
		const id = input?.id ?? crypto.randomUUID();
		const name = input?.name ?? "";
		const bodyMd = input?.bodyMd ?? "";

		const rows = await db
			.select({ max: sql<number | null>`max(${issue.sortOrder})` })
			.from(issue)
			.where(isNull(issue.deletedAt));
		const sortOrder = (rows[0]?.max ?? 0) + 1;

		const row: typeof issue.$inferInsert = {
			id,
			status: "open",
			name,
			bodyMd,
			createdAt: now,
			updatedAt: now,
			closedAt: null,
			deletedAt: null,
			sortOrder,
		};
		await db.insert(issue).values(row);
		return this.normalizeIssueRow(row as typeof issue.$inferSelect);
	}

	async updateIssue(
		id: string,
		updates: {
			name?: string;
			bodyMd?: string;
			status?: IssueStatus;
			sortOrder?: number;
		}
	): Promise<void> {
		const { db } = await this.clientPromise;
		const next: Partial<typeof issue.$inferInsert> = { updatedAt: Date.now() };
		if (updates.name !== undefined) next.name = updates.name;
		if (updates.bodyMd !== undefined) next.bodyMd = updates.bodyMd;
		if (updates.sortOrder !== undefined) next.sortOrder = updates.sortOrder;
		if (updates.status !== undefined) {
			next.status = updates.status;
			if (updates.status === "closed") next.closedAt = Date.now();
			if (updates.status === "open") next.closedAt = null;
		}
		const [existing] = await db
			.select({ id: issue.id })
			.from(issue)
			.where(and(eq(issue.id, id), isNull(issue.deletedAt)));
		if (!existing) throw new Error(`Issue ${id} not found`);
		await db.update(issue).set(next).where(eq(issue.id, id));
	}

	async closeIssue(id: string): Promise<void> {
		await this.updateIssue(id, { status: "closed" });
	}

	async reopenIssue(id: string): Promise<void> {
		await this.updateIssue(id, { status: "open" });
	}

	async deleteIssue(id: string): Promise<void> {
		const { db } = await this.clientPromise;
		const now = Date.now();
		const [existing] = await db
			.select({ id: issue.id })
			.from(issue)
			.where(and(eq(issue.id, id), isNull(issue.deletedAt)));
		if (!existing) throw new Error(`Issue ${id} not found`);
		await db
			.update(issue)
			.set({ deletedAt: now, updatedAt: now })
			.where(eq(issue.id, id));
	}

	async reorderIssues(
		order: { id: string; sortOrder: number }[]
	): Promise<void> {
		const { db, transaction } = await this.clientPromise;
		await transaction(async (tx) => {
			for (const item of order) {
				await tx.query(
					db
						.update(issue)
						.set({ sortOrder: item.sortOrder, updatedAt: Date.now() })
						.where(eq(issue.id, item.id))
				);
			}
		});
	}

	// -------------------------
	// Issue comments
	// -------------------------
	async getIssueComments(issueId: string): Promise<IssueComment[]> {
		const { db } = await this.clientPromise;
		const rows = await db
			.select()
			.from(issueComment)
			.where(
				and(eq(issueComment.issueId, issueId), isNull(issueComment.deletedAt))
			)
			.orderBy(asc(issueComment.createdAt));
		return rows.map((r) => this.normalizeIssueCommentRow(r));
	}

	async createIssueComment(input: {
		id?: string;
		issueId: string;
		bodyMd: string;
	}): Promise<IssueComment> {
		const { db } = await this.clientPromise;
		const now = Date.now();
		const id = input.id ?? crypto.randomUUID();

		const [existingIssue] = await db
			.select({ id: issue.id })
			.from(issue)
			.where(and(eq(issue.id, input.issueId), isNull(issue.deletedAt)));
		if (!existingIssue) throw new Error(`Issue ${input.issueId} not found`);

		const row: typeof issueComment.$inferInsert = {
			id,
			issueId: input.issueId,
			bodyMd: input.bodyMd,
			createdAt: now,
			updatedAt: now,
			deletedAt: null,
		};
		await db.insert(issueComment).values(row);
		return this.normalizeIssueCommentRow(
			row as typeof issueComment.$inferSelect
		);
	}

	async updateIssueComment(
		id: string,
		updates: { bodyMd?: string }
	): Promise<void> {
		const { db } = await this.clientPromise;
		const next: Partial<typeof issueComment.$inferInsert> = {
			updatedAt: Date.now(),
		};
		if (updates.bodyMd !== undefined) next.bodyMd = updates.bodyMd;
		const [existing] = await db
			.select({ id: issueComment.id })
			.from(issueComment)
			.where(and(eq(issueComment.id, id), isNull(issueComment.deletedAt)));
		if (!existing) throw new Error(`Issue comment ${id} not found`);
		await db.update(issueComment).set(next).where(eq(issueComment.id, id));
	}

	async deleteIssueComment(id: string): Promise<void> {
		const { db } = await this.clientPromise;
		const now = Date.now();
		const [existing] = await db
			.select({ id: issueComment.id })
			.from(issueComment)
			.where(and(eq(issueComment.id, id), isNull(issueComment.deletedAt)));
		if (!existing) throw new Error(`Issue comment ${id} not found`);
		await db
			.update(issueComment)
			.set({ deletedAt: now, updatedAt: now })
			.where(eq(issueComment.id, id));
	}

	// -------------------------
	// Experiments
	// -------------------------
	async getExperiments(options?: {
		status?: ExperimentStatus | "any";
	}): Promise<Experiment[]> {
		const { db } = await this.clientPromise;
		const status = options?.status ?? "active";
		const rows =
			status === "any"
				? await db.select().from(experiment).orderBy(asc(experiment.createdAt))
				: await db
						.select()
						.from(experiment)
						.where(eq(experiment.status, status))
						.orderBy(asc(experiment.createdAt));
		return rows.map((r) => this.normalizeExperimentRow(r));
	}

	async getExperiment(id: string): Promise<Experiment | null> {
		const { db } = await this.clientPromise;
		const rows = await db
			.select()
			.from(experiment)
			.where(eq(experiment.id, id))
			.limit(1);
		return rows.length ? this.normalizeExperimentRow(rows[0]) : null;
	}

	async createExperiment(input: {
		id?: string;
		title: string;
		bodyMdCurrent?: string;
		plannedGraduationAt: number;
	}): Promise<Experiment> {
		const { db, transaction } = await this.clientPromise;
		const now = Date.now();
		const id = input.id ?? crypto.randomUUID();
		const bodyMdCurrent = input.bodyMdCurrent ?? "";

		const expRow: typeof experiment.$inferInsert = {
			id,
			status: "active",
			title: input.title,
			bodyMdCurrent,
			createdAt: now,
			updatedAt: now,
			plannedGraduationAt: input.plannedGraduationAt,
			closedAt: null,
			graduatedAt: null,
		};

		await transaction(async (tx) => {
			await tx.query(db.insert(experiment).values(expRow));
			await tx.query(
				db.insert(experimentRevision).values({
					id: crypto.randomUUID(),
					experimentId: id,
					bodyMd: bodyMdCurrent,
					createdAt: now,
					source: "manual",
				})
			);
		});

		return this.normalizeExperimentRow(
			expRow as typeof experiment.$inferSelect
		);
	}

	async updateExperimentTitle(
		experimentId: string,
		title: string
	): Promise<void> {
		const { db } = await this.clientPromise;
		const [existing] = await db
			.select({ id: experiment.id })
			.from(experiment)
			.where(eq(experiment.id, experimentId));
		if (!existing) throw new Error(`Experiment ${experimentId} not found`);
		await db
			.update(experiment)
			.set({ title, updatedAt: Date.now() })
			.where(eq(experiment.id, experimentId));
	}

	async saveExperimentBody(input: {
		experimentId: string;
		bodyMdCurrent: string;
		source: ExperimentRevisionSource;
		atMs?: number;
	}): Promise<void> {
		const { db, transaction } = await this.clientPromise;
		const at = input.atMs ?? Date.now();

		await transaction(async (tx) => {
			const existing = await tx.query(
				db
					.select()
					.from(experiment)
					.where(eq(experiment.id, input.experimentId))
			);
			if (!existing.length)
				throw new Error(`Experiment ${input.experimentId} not found`);

			await tx.query(
				db
					.update(experiment)
					.set({ bodyMdCurrent: input.bodyMdCurrent, updatedAt: at })
					.where(eq(experiment.id, input.experimentId))
			);

			const latest = await tx.query(
				db
					.select()
					.from(experimentRevision)
					.where(eq(experimentRevision.experimentId, input.experimentId))
					.orderBy(desc(experimentRevision.createdAt))
					.limit(1)
			);
			const latestBody = latest.length ? latest[0].bodyMd : null;
			if (latestBody !== input.bodyMdCurrent) {
				await tx.query(
					db.insert(experimentRevision).values({
						id: crypto.randomUUID(),
						experimentId: input.experimentId,
						bodyMd: input.bodyMdCurrent,
						createdAt: at,
						source: input.source,
					})
				);
			}
		});
	}

	async deferExperiment(
		experimentId: string,
		nextPlannedGraduationAt: number
	): Promise<void> {
		const { db } = await this.clientPromise;
		const [existing] = await db
			.select({ id: experiment.id })
			.from(experiment)
			.where(eq(experiment.id, experimentId));
		if (!existing) throw new Error(`Experiment ${experimentId} not found`);
		await db
			.update(experiment)
			.set({
				plannedGraduationAt: nextPlannedGraduationAt,
				updatedAt: Date.now(),
			})
			.where(eq(experiment.id, experimentId));
	}

	async closeExperiment(experimentId: string): Promise<void> {
		const { db } = await this.clientPromise;
		const now = Date.now();
		const [existing] = await db
			.select({ id: experiment.id })
			.from(experiment)
			.where(eq(experiment.id, experimentId));
		if (!existing) throw new Error(`Experiment ${experimentId} not found`);
		await db
			.update(experiment)
			.set({ status: "closed", closedAt: now, updatedAt: now })
			.where(eq(experiment.id, experimentId));
	}

	async graduateExperimentToCommitment(
		experimentId: string
	): Promise<Commitment> {
		const { db, transaction } = await this.clientPromise;
		const now = Date.now();
		let created: Commitment | null = null;
		await transaction(async (tx) => {
			const rows = await tx.query(
				db.select().from(experiment).where(eq(experiment.id, experimentId))
			);
			if (!rows.length) throw new Error(`Experiment ${experimentId} not found`);
			const exp = rows[0];

			const commitmentRow: typeof commitment.$inferInsert = {
				id: crypto.randomUUID(),
				status: "active",
				title: exp.title,
				bodyMdCurrent: exp.bodyMdCurrent,
				createdAt: now,
				updatedAt: now,
				endedAt: null,
				originExperimentId: exp.id,
			};
			await tx.query(db.insert(commitment).values(commitmentRow));
			await tx.query(
				db
					.update(experiment)
					.set({ status: "graduated", graduatedAt: now, updatedAt: now })
					.where(eq(experiment.id, experimentId))
			);
			created = this.normalizeCommitmentRow(
				commitmentRow as typeof commitment.$inferSelect
			);
		});
		if (!created) throw new Error("Failed to create commitment");
		return created;
	}

	async getExperimentRevisions(
		experimentId: string
	): Promise<ExperimentRevision[]> {
		const { db } = await this.clientPromise;
		const rows = await db
			.select()
			.from(experimentRevision)
			.where(eq(experimentRevision.experimentId, experimentId))
			.orderBy(asc(experimentRevision.createdAt));
		return rows.map((r) => this.normalizeExperimentRevisionRow(r));
	}

	// -------------------------
	// Commitments
	// -------------------------
	async getCommitments(options?: {
		status?: CommitmentStatus | "any";
	}): Promise<Commitment[]> {
		const { db } = await this.clientPromise;
		const status = options?.status ?? "active";
		const rows =
			status === "any"
				? await db.select().from(commitment).orderBy(asc(commitment.createdAt))
				: await db
						.select()
						.from(commitment)
						.where(eq(commitment.status, status))
						.orderBy(asc(commitment.createdAt));
		return rows.map((r) => this.normalizeCommitmentRow(r));
	}

	async createCommitment(input: {
		id?: string;
		title: string;
		bodyMdCurrent?: string;
		originExperimentId?: string | null;
	}): Promise<Commitment> {
		const { db } = await this.clientPromise;
		const now = Date.now();
		const row: typeof commitment.$inferInsert = {
			id: input.id ?? crypto.randomUUID(),
			status: "active",
			title: input.title,
			bodyMdCurrent: input.bodyMdCurrent ?? "",
			createdAt: now,
			updatedAt: now,
			endedAt: null,
			originExperimentId: input.originExperimentId ?? null,
		};
		await db.insert(commitment).values(row);
		return this.normalizeCommitmentRow(row as typeof commitment.$inferSelect);
	}

	async updateCommitment(
		id: string,
		updates: { title?: string; bodyMdCurrent?: string }
	): Promise<void> {
		const { db } = await this.clientPromise;
		const [existing] = await db
			.select({ id: commitment.id })
			.from(commitment)
			.where(eq(commitment.id, id));
		if (!existing) throw new Error(`Commitment ${id} not found`);
		const next: Partial<typeof commitment.$inferInsert> = {
			updatedAt: Date.now(),
		};
		if (updates.title !== undefined) next.title = updates.title;
		if (updates.bodyMdCurrent !== undefined)
			next.bodyMdCurrent = updates.bodyMdCurrent;
		await db.update(commitment).set(next).where(eq(commitment.id, id));
	}

	async renewCommitment(id: string): Promise<void> {
		const { db } = await this.clientPromise;
		const [existing] = await db
			.select({ id: commitment.id })
			.from(commitment)
			.where(eq(commitment.id, id));
		if (!existing) throw new Error(`Commitment ${id} not found`);
		await db
			.update(commitment)
			.set({ updatedAt: Date.now() })
			.where(eq(commitment.id, id));
	}

	async endCommitment(id: string): Promise<void> {
		const { db } = await this.clientPromise;
		const now = Date.now();
		const [existing] = await db
			.select({ id: commitment.id })
			.from(commitment)
			.where(eq(commitment.id, id));
		if (!existing) throw new Error(`Commitment ${id} not found`);
		await db
			.update(commitment)
			.set({ status: "ended", endedAt: now, updatedAt: now })
			.where(eq(commitment.id, id));
	}

	async workshopCommitmentToExperiment(input: {
		commitmentId: string;
		nextPlannedGraduationAt: number;
	}): Promise<Experiment> {
		const { db, transaction } = await this.clientPromise;
		const now = Date.now();
		let created: Experiment | null = null;
		await transaction(async (tx) => {
			const rows = await tx.query(
				db
					.select()
					.from(commitment)
					.where(eq(commitment.id, input.commitmentId))
			);
			if (!rows.length)
				throw new Error(`Commitment ${input.commitmentId} not found`);
			const c = rows[0];

			await tx.query(
				db
					.update(commitment)
					.set({ status: "ended", endedAt: now, updatedAt: now })
					.where(eq(commitment.id, input.commitmentId))
			);

			const expId = crypto.randomUUID();
			const expRow: typeof experiment.$inferInsert = {
				id: expId,
				status: "active",
				title: c.title,
				bodyMdCurrent: c.bodyMdCurrent,
				createdAt: now,
				updatedAt: now,
				plannedGraduationAt: input.nextPlannedGraduationAt,
				closedAt: null,
				graduatedAt: null,
			};
			await tx.query(db.insert(experiment).values(expRow));
			await tx.query(
				db.insert(experimentRevision).values({
					id: crypto.randomUUID(),
					experimentId: expId,
					bodyMd: c.bodyMdCurrent,
					createdAt: now,
					source: "manual",
				})
			);
			created = this.normalizeExperimentRow(
				expRow as typeof experiment.$inferSelect
			);
		});
		if (!created) throw new Error("Failed to create experiment");
		return created;
	}

	// -------------------------
	// Daily check-ins
	// -------------------------
	async getDailyCheckin(day: string): Promise<DailyCheckin | null> {
		const { db } = await this.clientPromise;
		const rows = await db
			.select()
			.from(dailyCheckin)
			.where(eq(dailyCheckin.day, day))
			.limit(1);
		return rows.length ? this.normalizeDailyCheckinRow(rows[0]) : null;
	}

	async getOrCreateDailyCheckin(day: string): Promise<DailyCheckin> {
		const { db } = await this.clientPromise;
		const existing = await this.getDailyCheckin(day);
		if (existing) return existing;
		const now = Date.now();
		const row: typeof dailyCheckin.$inferInsert = {
			day,
			createdAt: now,
			completedAt: null,
			reflectionMd: "",
		};
		await db.insert(dailyCheckin).values(row);
		return this.normalizeDailyCheckinRow(
			row as typeof dailyCheckin.$inferSelect
		);
	}

	async updateDailyCheckin(
		day: string,
		updates: { reflectionMd?: string }
	): Promise<void> {
		const { db } = await this.clientPromise;
		const [existing] = await db
			.select({ day: dailyCheckin.day })
			.from(dailyCheckin)
			.where(eq(dailyCheckin.day, day));
		if (!existing) throw new Error(`Daily check-in ${day} not found`);
		const next: Partial<typeof dailyCheckin.$inferInsert> = {};
		if (updates.reflectionMd !== undefined)
			next.reflectionMd = updates.reflectionMd;
		if (Object.keys(next).length === 0) return;
		await db.update(dailyCheckin).set(next).where(eq(dailyCheckin.day, day));
	}

	async completeDailyCheckin(day: string): Promise<void> {
		const { db } = await this.clientPromise;
		const now = Date.now();
		const [existing] = await db
			.select({ day: dailyCheckin.day })
			.from(dailyCheckin)
			.where(eq(dailyCheckin.day, day));
		if (!existing) throw new Error(`Daily check-in ${day} not found`);
		await db
			.update(dailyCheckin)
			.set({ completedAt: now })
			.where(eq(dailyCheckin.day, day));
	}

	// -------------------------
	// Iteration reviews
	// -------------------------
	async getIterationReview(
		iterationEndAt: number
	): Promise<IterationReview | null> {
		const { db } = await this.clientPromise;
		const rows = await db
			.select()
			.from(iterationReview)
			.where(eq(iterationReview.iterationEndAt, iterationEndAt))
			.limit(1);
		return rows.length ? this.normalizeIterationReviewRow(rows[0]) : null;
	}

	async getOrCreateIterationReview(
		iterationEndAt: number
	): Promise<IterationReview> {
		const { db } = await this.clientPromise;
		const existing = await this.getIterationReview(iterationEndAt);
		if (existing) return existing;
		const now = Date.now();
		const row: typeof iterationReview.$inferInsert = {
			iterationEndAt,
			createdAt: now,
			completedAt: null,
			reviewMd: "",
		};
		await db.insert(iterationReview).values(row);
		return this.normalizeIterationReviewRow(
			row as typeof iterationReview.$inferSelect
		);
	}

	async updateIterationReview(
		iterationEndAt: number,
		updates: { reviewMd?: string }
	): Promise<void> {
		const { db } = await this.clientPromise;
		const [existing] = await db
			.select({ iterationEndAt: iterationReview.iterationEndAt })
			.from(iterationReview)
			.where(eq(iterationReview.iterationEndAt, iterationEndAt));
		if (!existing)
			throw new Error(`Iteration review ${iterationEndAt} not found`);
		const next: Partial<typeof iterationReview.$inferInsert> = {};
		if (updates.reviewMd !== undefined) next.reviewMd = updates.reviewMd;
		if (Object.keys(next).length === 0) return;
		await db
			.update(iterationReview)
			.set(next)
			.where(eq(iterationReview.iterationEndAt, iterationEndAt));
	}

	async canCompleteIterationReview(iterationEndAt: number): Promise<boolean> {
		const { db } = await this.clientPromise;
		const rows = await db
			.select({
				count: sql<number>`count(*)`,
			})
			.from(experiment)
			.where(
				and(
					eq(experiment.status, "active"),
					lte(experiment.plannedGraduationAt, iterationEndAt)
				)
			);
		return (rows[0]?.count ?? 0) === 0;
	}

	async completeIterationReview(iterationEndAt: number): Promise<void> {
		const { db, transaction } = await this.clientPromise;
		const now = Date.now();
		await transaction(async (tx) => {
			const dueRows = await tx.query(
				db
					.select({ count: sql<number>`count(*)` })
					.from(experiment)
					.where(
						and(
							eq(experiment.status, "active"),
							lte(experiment.plannedGraduationAt, iterationEndAt)
						)
					)
			);
			if ((dueRows[0]?.count ?? 0) > 0) {
				throw new Error(
					"Cannot complete iteration review until all due experiments are actioned"
				);
			}
			const rows = await tx.query(
				db
					.select()
					.from(iterationReview)
					.where(eq(iterationReview.iterationEndAt, iterationEndAt))
			);
			if (!rows.length)
				throw new Error(`Iteration review ${iterationEndAt} not found`);

			await tx.query(
				db
					.update(iterationReview)
					.set({ completedAt: now })
					.where(eq(iterationReview.iterationEndAt, iterationEndAt))
			);

			await tx.query(
				db.insert(appState).values({ id: 1 }).onConflictDoNothing()
			);
			const stateRows = await tx.query(
				db.select().from(appState).where(eq(appState.id, 1))
			);
			const weeks = stateRows[0]?.iterationLengthWeeks ?? 2;
			const nextAt = iterationEndAt + weeks * 7 * 24 * 60 * 60 * 1000;
			await tx.query(
				db
					.update(appState)
					.set({ nextIterationReviewAt: nextAt })
					.where(eq(appState.id, 1))
			);
		});
	}
}

export const dataLayer: DataLayer = new DataLayerImpl();
export const createDataLayer = (databaseName?: string): DataLayer =>
	new DataLayerImpl(databaseName);
