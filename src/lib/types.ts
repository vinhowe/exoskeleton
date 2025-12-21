export interface Task {
	id: string;
	title: string;
	status: string;
	createdAt: number;
	archivedAt: number | null;
	finishedAt: number | null;
	dueDay: string | null;
	dueTime: number | null;
	inboxOrder: number | null;
	latestEstimateMinutes: number | null;
}

export interface EventRecord {
	id: string;
	title: string;
	day: string;
	startAt: number;
	endAt: number;
	completedAt: number | null;
}

export interface TimeBlockRecord {
	id: string;
	name: string | null;
	taskId: string | null;
	startAt: number;
	endAt: number | null;
}

export interface PlannedBlockRecord {
	id: string;
	taskId: string | null;
	title: string | null;
	day: string;
	startAt: number;
	endAt: number;
}

export interface EfficiencyBlockRecord {
	id: string;
	taskId: string | null;
	day: string;
	startAt: number;
	endAt: number;
	targetPercent: number; // 1..100
}

export interface AppState {
	lastRecordedTaskId: string | null;
	nextTaskNumber: number;
	nextEventNumber: number;
	snapMinutes: number;
	iterationLengthWeeks: number;
	nextIterationReviewAt: number | null;
	dailyCheckinHour: number;
	iterationReviewHour: number;
}

export interface TaskEstimate {
	id: number;
	taskId: string;
	minutes: number;
	at: number;
}

export type IssueStatus = "open" | "closed";
export interface Issue {
	id: string;
	status: IssueStatus;
	name: string;
	bodyMd: string;
	createdAt: number;
	updatedAt: number;
	closedAt: number | null;
	deletedAt: number | null;
	sortOrder: number;
}

export interface IssueComment {
	id: string;
	issueId: string;
	bodyMd: string;
	createdAt: number;
	updatedAt: number;
	deletedAt: number | null;
}

export type ExperimentStatus = "active" | "closed" | "graduated";
export interface Experiment {
	id: string;
	status: ExperimentStatus;
	title: string;
	bodyMdCurrent: string;
	createdAt: number;
	updatedAt: number;
	plannedGraduationAt: number;
	closedAt: number | null;
	graduatedAt: number | null;
}

export type ExperimentRevisionSource = "checkin" | "manual";
export interface ExperimentRevision {
	id: string;
	experimentId: string;
	bodyMd: string;
	createdAt: number;
	source: ExperimentRevisionSource;
}

export type CommitmentStatus = "active" | "ended";
export interface Commitment {
	id: string;
	status: CommitmentStatus;
	title: string;
	bodyMdCurrent: string;
	createdAt: number;
	updatedAt: number;
	endedAt: number | null;
	originExperimentId: string | null;
}

export interface DailyCheckin {
	day: string; // YYYY-MM-DD
	createdAt: number;
	completedAt: number | null;
	reflectionMd: string;
}

export interface IterationReview {
	iterationEndAt: number;
	createdAt: number;
	completedAt: number | null;
	reviewMd: string;
}

export interface DataLayer {
	init(): Promise<void>;
	getTasks(): Promise<Task[]>;
	getEvents(days: string[]): Promise<EventRecord[]>;
	createTask(input: {
		id: string;
		title: string;
		status?: string;
		createdAt?: number;
		dueDay?: string | null;
		dueTime?: number | null;
		inboxOrder?: number | null;
		finishedAt?: number | null;
		archivedAt?: number | null;
	}): Promise<Task>;
	renameTask(id: string, title: string): Promise<void>;
	updateTask(
		id: string,
		updates: {
			status?: string;
			dueDay?: string | null;
			dueTime?: number | null;
			inboxOrder?: number | null;
			finishedAt?: number | null;
			archivedAt?: number | null;
		}
	): Promise<void>;
	deleteTask(id: string): Promise<void>;
	getTaskEstimates(taskIds?: string[]): Promise<TaskEstimate[]>;
	createTaskEstimate(
		taskId: string,
		minutes: number,
		atMs?: number
	): Promise<void>;
	getTimeBlocks(startMs: number, endMs: number): Promise<TimeBlockRecord[]>;
	getTimeBlocksForTasks(taskIds: string[]): Promise<TimeBlockRecord[]>;
	createTimeBlock(input: {
		id: string;
		taskId?: string | null;
		name?: string | null;
		startAt: number;
		endAt?: number | null;
	}): Promise<void>;
	updateTimeBlock(
		id: string,
		updates: {
			taskId?: string | null;
			name?: string | null;
			startAt?: number;
			endAt?: number | null;
		}
	): Promise<void>;
	stopTimeBlock(id: string, endAt: number): Promise<void>;
	deleteTimeBlock(id: string): Promise<void>;
	getPlannedBlocks(days: string[]): Promise<PlannedBlockRecord[]>;
	getPlannedBlocksForTasks(taskIds: string[]): Promise<PlannedBlockRecord[]>;
	createPlannedBlock(input: {
		id: string;
		taskId?: string | null;
		title?: string | null;
		day: string;
		startAt: number;
		endAt: number;
	}): Promise<void>;
	updatePlannedBlock(
		id: string,
		updates: {
			taskId?: string | null;
			title?: string | null;
			day?: string;
			startAt?: number;
			endAt?: number;
		}
	): Promise<void>;
	deletePlannedBlock(id: string): Promise<void>;
	getEfficiencyBlocks(days: string[]): Promise<EfficiencyBlockRecord[]>;
	createEfficiencyBlock(input: {
		id: string;
		taskId?: string | null;
		day: string;
		startAt: number;
		endAt: number;
		targetPercent: number;
	}): Promise<void>;
	updateEfficiencyBlock(
		id: string,
		updates: {
			taskId?: string | null;
			day?: string;
			startAt?: number;
			endAt?: number;
			targetPercent?: number;
		}
	): Promise<void>;
	deleteEfficiencyBlock(id: string): Promise<void>;
	getActiveRecording(): Promise<TimeBlockRecord | null>;
	getAppState(): Promise<AppState>;
	setLastRecordedTaskId(taskId: string | null): Promise<void>;
	getNextTaskNumber(): Promise<number>;
	getNextEventNumber(): Promise<number>;
	setSnapMinutes(minutes: number): Promise<void>;

	createEvent(input: {
		id: string;
		title: string;
		day: string;
		startAt: number;
		endAt: number;
		completedAt?: number | null;
	}): Promise<EventRecord>;
	updateEvent(
		id: string,
		updates: {
			title?: string;
			day?: string;
			startAt?: number;
			endAt?: number;
			completedAt?: number | null;
		}
	): Promise<void>;
	deleteEvent(id: string): Promise<void>;

	// Iteration configuration
	setIterationConfig(updates: {
		iterationLengthWeeks?: number;
		nextIterationReviewAt?: number | null;
		dailyCheckinHour?: number;
		iterationReviewHour?: number;
	}): Promise<void>;

	// Issues
	getIssues(options?: {
		includeClosed?: boolean;
		limit?: number;
	}): Promise<Issue[]>;
	getIssue(id: string): Promise<Issue | null>;
	createIssue(input?: {
		id?: string;
		name?: string;
		bodyMd?: string;
	}): Promise<Issue>;
	updateIssue(
		id: string,
		updates: {
			name?: string;
			bodyMd?: string;
			status?: IssueStatus;
			sortOrder?: number;
		}
	): Promise<void>;
	closeIssue(id: string): Promise<void>;
	reopenIssue(id: string): Promise<void>;
	deleteIssue(id: string): Promise<void>;
	reorderIssues(order: { id: string; sortOrder: number }[]): Promise<void>;

	// Issue comments
	getIssueComments(issueId: string): Promise<IssueComment[]>;
	createIssueComment(input: {
		id?: string;
		issueId: string;
		bodyMd: string;
	}): Promise<IssueComment>;
	updateIssueComment(id: string, updates: { bodyMd?: string }): Promise<void>;
	deleteIssueComment(id: string): Promise<void>;

	// Experiments
	getExperiments(options?: {
		status?: ExperimentStatus | "any";
	}): Promise<Experiment[]>;
	getExperiment(id: string): Promise<Experiment | null>;
	createExperiment(input: {
		id?: string;
		title: string;
		bodyMdCurrent?: string;
		plannedGraduationAt: number;
	}): Promise<Experiment>;
	updateExperimentTitle(experimentId: string, title: string): Promise<void>;
	saveExperimentBody(input: {
		experimentId: string;
		bodyMdCurrent: string;
		source: ExperimentRevisionSource;
		atMs?: number;
	}): Promise<void>;
	deferExperiment(
		experimentId: string,
		nextPlannedGraduationAt: number
	): Promise<void>;
	closeExperiment(experimentId: string): Promise<void>;
	graduateExperimentToCommitment(experimentId: string): Promise<Commitment>;
	getExperimentRevisions(experimentId: string): Promise<ExperimentRevision[]>;

	// Commitments
	getCommitments(options?: {
		status?: CommitmentStatus | "any";
	}): Promise<Commitment[]>;
	createCommitment(input: {
		id?: string;
		title: string;
		bodyMdCurrent?: string;
		originExperimentId?: string | null;
	}): Promise<Commitment>;
	updateCommitment(
		id: string,
		updates: { title?: string; bodyMdCurrent?: string }
	): Promise<void>;
	renewCommitment(id: string): Promise<void>;
	endCommitment(id: string): Promise<void>;
	workshopCommitmentToExperiment(input: {
		commitmentId: string;
		nextPlannedGraduationAt: number;
	}): Promise<Experiment>;

	// Daily check-ins
	getDailyCheckin(day: string): Promise<DailyCheckin | null>;
	getOrCreateDailyCheckin(day: string): Promise<DailyCheckin>;
	updateDailyCheckin(
		day: string,
		updates: { reflectionMd?: string }
	): Promise<void>;
	completeDailyCheckin(day: string): Promise<void>;

	// Iteration reviews
	getIterationReview(iterationEndAt: number): Promise<IterationReview | null>;
	getOrCreateIterationReview(iterationEndAt: number): Promise<IterationReview>;
	updateIterationReview(
		iterationEndAt: number,
		updates: { reviewMd?: string }
	): Promise<void>;
	canCompleteIterationReview(iterationEndAt: number): Promise<boolean>;
	completeIterationReview(iterationEndAt: number): Promise<void>;
}
