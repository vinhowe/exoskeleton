import { dataLayer } from "$lib/dataLayer";
import type {
	Task,
	TimeBlockRecord,
	PlannedBlockRecord,
	EfficiencyBlockRecord,
	AppState,
} from "$lib/types";
import {
	clampToScheduleRange,
	dayEndMs,
	msToDay,
} from "$lib/utils/scheduleConfig";

// Types
export type SelectableItem =
	| { type: "planned"; id: string }
	| { type: "efficiency"; id: string }
	| { type: "recorded"; id: string }
	| { type: "task"; id: string };

export type ViewMode = "day" | "week" | "tenday";
export type SnapMinutes = 5 | 15;

type BlockTimeStatus = {
	estimateMinutes: number;
	recordedMinutesBefore: number;
	timeLeftMinutes: number;
};

export function createTimelineStore() {
	const DEFAULT_TASK_DURATION_MINUTES = 30;
	const VIEW_MODE_STORAGE_KEY = "exoskeleton:viewMode";
	// Helpers
	const dayToLocalDate = (day: string) => new Date(`${day}T00:00:00`);
	const isViewMode = (v: unknown): v is ViewMode =>
		v === "day" || v === "week" || v === "tenday";

	// View state
	let viewMode = $state<ViewMode>("week");
	// Use local calendar day (not UTC) so "today" doesn't roll over early in negative timezones.
	let viewAnchor = $state(msToDay(Date.now()));
	let snapMinutes = $state<SnapMinutes>(5);

	// Persisted view mode (client only)
	if (typeof window !== "undefined") {
		const saved = window.localStorage.getItem(VIEW_MODE_STORAGE_KEY);
		if (isViewMode(saved)) viewMode = saved;
	}

	// Live clock to keep "now" in sync
	let nowMs = $state(Date.now());
	if (typeof window !== "undefined") {
		const updateNow = () => (nowMs = Date.now());
		updateNow();
		setInterval(updateNow, 1000);
	}

	// Data state
	let tasks = $state<Task[]>([]);
	let timeBlocks = $state<TimeBlockRecord[]>([]);
	let timeBlocksForStatus = $state<TimeBlockRecord[]>([]);
	let plannedBlocks = $state<PlannedBlockRecord[]>([]);
	let plannedBlocksForStatus = $state<PlannedBlockRecord[]>([]);
	let efficiencyBlocks = $state<EfficiencyBlockRecord[]>([]);
	let activeRecording = $state<TimeBlockRecord | null>(null);
	let appStateData = $state<AppState>({
		lastRecordedTaskId: null,
		nextTaskNumber: 1,
		nextEventNumber: 1,
		snapMinutes: 5,
		iterationLengthWeeks: 2,
		nextIterationReviewAt: null,
		dailyCheckinHour: 8,
		iterationReviewHour: 8,
	});
	let loading = $state(true);

	// Selection state
	let selection = $state<SelectableItem[]>([]);

	// Computed days in view
	const viewDays = $derived.by(() => {
		const days: string[] = [];
		const startDate = dayToLocalDate(viewAnchor);
		const count = viewMode === "day" ? 1 : viewMode === "week" ? 7 : 10;
		for (let i = 0; i < count; i++) {
			const d = new Date(startDate);
			d.setDate(startDate.getDate() + i);
			days.push(msToDay(d.getTime()));
		}
		return days;
	});

	// Simulated "now" - current time of day on the first day of view
	const simulatedNow = $derived.by(() => {
		const now = new Date(nowMs);
		const target = dayToLocalDate(viewDays[0]);
		target.setHours(now.getHours(), now.getMinutes(), now.getSeconds(), 0);
		return target.getTime();
	});

	// Editing item derived
	const editingItem = $derived(selection.length === 1 ? selection[0] : null);

	// Context-aware task for recording
	const contextTaskId = $derived.by(() => {
		if (editingItem) {
			if (editingItem.type === "task") return editingItem.id;
			if (editingItem.type === "planned") {
				const block = plannedBlocks.find((b) => b.id === editingItem.id);
				// If the selected block has no task, fall back to last recorded task.
				if (block?.taskId) return block.taskId;
			}
			if (editingItem.type === "efficiency") {
				const block = efficiencyBlocks.find((b) => b.id === editingItem.id);
				// If the selected block has no task, fall back to last recorded task.
				if (block?.taskId) return block.taskId;
			}
			if (editingItem.type === "recorded") {
				const block = timeBlocks.find((b) => b.id === editingItem.id);
				// If the selected recording is unassigned, fall back to last recorded task.
				if (block?.taskId) return block.taskId;
			}
		}
		return appStateData.lastRecordedTaskId;
	});

	// Whether the "record task" button should be enabled (i.e. we have a task context).
	const canStartTaskRecording = $derived(contextTaskId !== null);

	const canRecord = $derived(
		contextTaskId !== null || activeRecording !== null
	);

	const taskBlocks = $derived.by(() => {
		return tasks
			.map((task) => {
				if (task.finishedAt) return null;
				if (!task.dueDay || task.dueTime === null) return null;
				const durationMinutes =
					task.latestEstimateMinutes ?? DEFAULT_TASK_DURATION_MINUTES;
				const durationMs = durationMinutes * 60 * 1000;
				const endAt = clampToScheduleRange(task.dueTime, task.dueDay);
				return {
					id: task.id,
					taskId: task.id,
					day: task.dueDay,
					startAt: endAt - durationMs,
					endAt,
					fixed: false,
				};
			})
			.filter(
				(
					b
				): b is {
					id: string;
					taskId: string;
					day: string;
					startAt: number;
					endAt: number;
					fixed: boolean;
				} => Boolean(b)
			);
	});

	// Load data
	async function loadData() {
		await dataLayer.init();
		// Pull all time blocks up to the end of the visible range so we can
		// compute historical effort for task progress.
		const startMs = 0;
		const endMs = dayEndMs(viewDays[viewDays.length - 1]);

		const [t, tb, pb, eb, ar, as] = await Promise.all([
			dataLayer.getTasks(),
			dataLayer.getTimeBlocks(startMs, endMs),
			dataLayer.getPlannedBlocks(viewDays),
			dataLayer.getEfficiencyBlocks(viewDays),
			dataLayer.getActiveRecording(),
			dataLayer.getAppState(),
		]);
		const taskIds = t.map((task) => task.id);
		const [pbAllForTasks, tbAllForTasks] = await Promise.all([
			dataLayer.getPlannedBlocksForTasks(taskIds),
			dataLayer.getTimeBlocksForTasks(taskIds),
		]);

		tasks = t;
		timeBlocks = tb;
		timeBlocksForStatus = tbAllForTasks;
		plannedBlocks = pb;
		plannedBlocksForStatus = pbAllForTasks;
		efficiencyBlocks = eb;
		activeRecording = ar;
		appStateData = as;
		snapMinutes = as.snapMinutes === 15 ? 15 : 5;
		loading = false;
	}

	// Navigation
	function navigate(direction: -1 | 1) {
		// Parse viewAnchor as local midnight (not UTC) to avoid off-by-one day shifts.
		const d = dayToLocalDate(viewAnchor);
		const offset = viewMode === "day" ? 1 : viewMode === "week" ? 7 : 10;
		d.setDate(d.getDate() + direction * offset);
		viewAnchor = msToDay(d.getTime());
	}

	function goToToday() {
		viewAnchor = msToDay(Date.now());
	}

	function setViewMode(mode: ViewMode) {
		viewMode = mode;
		if (typeof window !== "undefined") {
			window.localStorage.setItem(VIEW_MODE_STORAGE_KEY, mode);
		}
	}

	async function setSnapMinutes(minutes: SnapMinutes) {
		snapMinutes = minutes;
		await dataLayer.setSnapMinutes(minutes);
	}

	async function toggleSnapMinutes() {
		await setSnapMinutes(snapMinutes === 5 ? 15 : 5);
	}

	// Recording functions
	async function startRecording(taskId: string) {
		const id = crypto.randomUUID();
		// Use real wall-clock time for recordings.
		// `simulatedNow` is anchored to the first visible day for UI "time-of-day" simulation,
		// and should not be persisted into recorded time blocks.
		const startAt = Date.now();
		await dataLayer.createTimeBlock({
			id,
			taskId,
			startAt,
			endAt: null,
		});
		await dataLayer.setLastRecordedTaskId(taskId);
		await loadData();
		selection = [{ type: "recorded", id }];
	}

	// Start a recording with no associated task.
	// IMPORTANT: This must NOT overwrite `lastRecordedTaskId`.
	async function startUnassignedRecording() {
		const id = crypto.randomUUID();
		const startAt = Date.now();
		await dataLayer.createTimeBlock({
			id,
			taskId: null,
			startAt,
			endAt: null,
		});
		await loadData();
		selection = [{ type: "recorded", id }];
	}

	async function stopRecording() {
		if (!activeRecording) return;
		await dataLayer.stopTimeBlock(activeRecording.id, Date.now());
		await loadData();
	}

	async function finishTask(taskId: string) {
		await stopRecording();
		await dataLayer.updateTask(taskId, { finishedAt: Date.now() });
		await loadData();
	}

	async function undoFinishTask(taskId: string) {
		await dataLayer.updateTask(taskId, { finishedAt: null });
		await loadData();
	}

	// Task functions
	type TaskCreationOptions = {
		dueDay?: string;
		dueTime?: number | null;
		estimateMinutes?: number | null;
	};

	async function createTask(
		title?: string | null,
		options: TaskCreationOptions = {}
	) {
		const id = crypto.randomUUID();
		const finalTitle = title ?? `Task ${await dataLayer.getNextTaskNumber()}`;
		await dataLayer.createTask({
			id,
			title: finalTitle,
			status: "active",
			createdAt: Date.now(),
		});
		if (options.dueDay !== undefined || options.dueTime !== undefined) {
			await dataLayer.updateTask(id, {
				dueDay: options.dueDay ?? null,
				dueTime: options.dueTime ?? null,
			});
		}
		if (
			options.estimateMinutes !== undefined &&
			options.estimateMinutes !== null
		) {
			await dataLayer.createTaskEstimate(id, options.estimateMinutes);
		}
		await loadData();
		selection = [{ type: "task", id }];
		return id;
	}

	async function renameTask(id: string, title: string) {
		await dataLayer.renameTask(id, title);
		await loadData();
	}

	async function updateTask(
		id: string,
		updates: {
			dueDay?: string | null;
			dueTime?: number | null;
			inboxOrder?: number | null;
		}
	) {
		await dataLayer.updateTask(id, updates);
		await loadData();
	}

	async function reorderInboxTasks(orderedTaskIds: string[]) {
		// Persist a stable order for undated/untimed inbox tasks.
		// Use 1..N to keep values small.
		for (let i = 0; i < orderedTaskIds.length; i++) {
			await dataLayer.updateTask(orderedTaskIds[i], { inboxOrder: i + 1 });
		}
		await loadData();
	}

	async function addTaskEstimate(
		taskId: string,
		minutes: number,
		atMs?: number
	) {
		await dataLayer.createTaskEstimate(taskId, minutes, atMs);
		await loadData();
	}

	async function deleteTask(id: string) {
		await dataLayer.deleteTask(id);
		if (selection.some((s) => s.type === "task" && s.id === id)) {
			selection = selection.filter((s) => !(s.type === "task" && s.id === id));
		}
		await loadData();
	}

	// Planned block functions
	async function createPlannedBlock(
		day: string,
		startAt: number,
		endAt: number,
		options?: { taskId?: string; title?: string | null }
	) {
		const id = crypto.randomUUID();
		await dataLayer.createPlannedBlock({
			id,
			taskId: options?.taskId,
			title: options?.title ?? null,
			day,
			startAt,
			endAt,
		});
		await loadData();
		return id;
	}

	async function updatePlannedBlock(
		id: string,
		updates: {
			day?: string;
			startAt?: number;
			endAt?: number;
			task?: string;
			title?: string | null;
		}
	) {
		await dataLayer.updatePlannedBlock(id, {
			taskId: updates.task,
			title: updates.title,
			day: updates.day,
			startAt: updates.startAt,
			endAt: updates.endAt,
		});
		await loadData();
	}

	async function deletePlannedBlock(id: string) {
		await dataLayer.deletePlannedBlock(id);
		await loadData();
	}

	async function createEfficiencyBlock(
		day: string,
		startAt: number,
		endAt: number,
		options?: { taskId?: string | null; targetPercent?: number }
	) {
		const id = crypto.randomUUID();
		await dataLayer.createEfficiencyBlock({
			id,
			taskId: options?.taskId ?? null,
			day,
			startAt,
			endAt,
			targetPercent: options?.targetPercent ?? 80,
		});
		await loadData();
		return id;
	}

	async function updateEfficiencyBlock(
		id: string,
		updates: {
			day?: string;
			startAt?: number;
			endAt?: number;
			task?: string | null;
			targetPercent?: number;
		}
	) {
		await dataLayer.updateEfficiencyBlock(id, {
			taskId: updates.task,
			day: updates.day,
			startAt: updates.startAt,
			endAt: updates.endAt,
			targetPercent: updates.targetPercent,
		});
		await loadData();
	}

	async function deleteEfficiencyBlock(id: string) {
		await dataLayer.deleteEfficiencyBlock(id);
		await loadData();
	}

	async function deleteRecordedBlock(id: string) {
		await dataLayer.deleteTimeBlock(id);
		await loadData();
	}

	async function createRecordedBlock(
		day: string,
		startAt: number,
		endAt: number,
		taskId?: string
	) {
		const id = crypto.randomUUID();
		await dataLayer.createTimeBlock({
			id,
			taskId,
			startAt,
			endAt,
		});
		if (taskId) await dataLayer.setLastRecordedTaskId(taskId);
		await loadData();
		return id;
	}

	async function updateRecordedBlock(
		id: string,
		updates: {
			startAt?: number;
			endAt?: number;
			task?: string | null;
			name?: string | null;
		}
	) {
		await dataLayer.updateTimeBlock(id, {
			startAt: updates.startAt,
			endAt: updates.endAt,
			taskId: updates.task,
			name: updates.name,
		});
		await loadData();
	}

	// Split (cut) a block into two blocks at `atMs`.
	// `atMs` is expected to already be snapped (floored) by the caller.
	async function splitItem(
		item:
			| { type: "planned"; id: string }
			| { type: "efficiency"; id: string }
			| { type: "recorded"; id: string },
		atMs: number
	) {
		if (item.type === "planned") {
			const block = plannedBlocks.find((b) => b.id === item.id);
			if (!block) return;
			if (atMs <= block.startAt || atMs >= block.endAt) return;

			const newId = crypto.randomUUID();
			await dataLayer.updatePlannedBlock(block.id, { endAt: atMs });
			await dataLayer.createPlannedBlock({
				id: newId,
				taskId: block.taskId ?? null,
				title: block.title ?? null,
				day: block.day,
				startAt: atMs,
				endAt: block.endAt,
			});
			await loadData();
			selection = [
				{ type: "planned", id: block.id },
				{ type: "planned", id: newId },
			];
			return;
		}

		if (item.type === "efficiency") {
			const block = efficiencyBlocks.find((b) => b.id === item.id);
			if (!block) return;
			if (atMs <= block.startAt || atMs >= block.endAt) return;

			const newId = crypto.randomUUID();
			await dataLayer.updateEfficiencyBlock(block.id, { endAt: atMs });
			await dataLayer.createEfficiencyBlock({
				id: newId,
				taskId: block.taskId ?? null,
				day: block.day,
				startAt: atMs,
				endAt: block.endAt,
				targetPercent: block.targetPercent,
			});
			await loadData();
			selection = [
				{ type: "efficiency", id: block.id },
				{ type: "efficiency", id: newId },
			];
			return;
		}

		const block = timeBlocks.find((b) => b.id === item.id);
		if (!block) return;
		if (block.endAt === null) return; // don't split an active recording
		if (atMs <= block.startAt || atMs >= block.endAt) return;

		const newId = crypto.randomUUID();
		await dataLayer.updateTimeBlock(block.id, { endAt: atMs });
		await dataLayer.createTimeBlock({
			id: newId,
			taskId: block.taskId ?? null,
			name: block.name ?? null,
			startAt: atMs,
			endAt: block.endAt,
		});
		await loadData();
		selection = [
			{ type: "recorded", id: block.id },
			{ type: "recorded", id: newId },
		];
	}

	// Selection helpers
	function selectItem(item: SelectableItem, additive: boolean) {
		if (additive) {
			const exists = selection.find(
				(s) => s.type === item.type && s.id === item.id
			);
			if (exists) {
				selection = selection.filter(
					(s) => !(s.type === item.type && s.id === item.id)
				);
			} else {
				selection = [...selection, item];
			}
		} else {
			selection = [item];
		}
	}

	function clearSelection() {
		selection = [];
	}

	function setSelection(items: SelectableItem[]) {
		selection = items;
	}

	async function deleteSelection() {
		if (selection.length === 0) return;

		for (const item of selection) {
			if (item.type === "planned") {
				await deletePlannedBlock(item.id);
			} else if (item.type === "efficiency") {
				await deleteEfficiencyBlock(item.id);
			} else if (item.type === "recorded") {
				await deleteRecordedBlock(item.id);
			} else if (item.type === "task") {
				await deleteTask(item.id);
			}
		}

		selection = [];
	}

	function isSelected(item: SelectableItem): boolean {
		return selection.some((s) => s.type === item.type && s.id === item.id);
	}

	// Task lookup helper
	function getTaskForBlock(taskId: string | null): Task | null {
		if (!taskId) return null;
		return tasks.find((t) => t.id === taskId) ?? null;
	}

	// Handle play/stop recording
	function handlePlayClick() {
		if (activeRecording) {
			stopRecording();
		} else if (contextTaskId) {
			startRecording(contextTaskId);
		}
	}

	function handleUnassignedPlayClick() {
		if (activeRecording) {
			stopRecording();
		} else {
			startUnassignedRecording();
		}
	}

	function handleFinishClick() {
		if (activeRecording && activeRecording.taskId) {
			finishTask(activeRecording.taskId);
		}
	}

	// Task progress helpers
	function getEstimateMinutesForBlock(block: {
		taskId: string;
		startAt: number;
		endAt: number;
	}): number {
		const task = getTaskForBlock(block.taskId);
		if (
			task?.latestEstimateMinutes !== null &&
			task?.latestEstimateMinutes !== undefined
		) {
			return task.latestEstimateMinutes;
		}
		const durationMs = block.endAt - block.startAt;
		return Math.max(1, Math.round(durationMs / 60000));
	}

	function getRecordedMinutesBefore(taskId: string | null, beforeMs: number) {
		if (!taskId) return 0;
		const blocks = timeBlocksForStatus;
		let totalMs = 0;
		for (const b of blocks) {
			if (b.taskId !== taskId) continue;
			if (b.startAt >= beforeMs) continue;
			// Ongoing recordings should use real "now" as their effective end.
			const endAt = b.endAt ?? nowMs;
			const cappedEnd = Math.min(endAt, beforeMs);
			const duration = Math.max(0, cappedEnd - b.startAt);
			totalMs += duration;
		}
		return totalMs / 60000;
	}

	const taskTimeStatuses = $derived.by(() => {
		const statuses = new Map<
			string,
			{
				task: BlockTimeStatus | null;
				planned: Map<string, BlockTimeStatus>;
			}
		>();

		for (const task of tasks) {
			const plannedForTask = plannedBlocksForStatus
				.filter((b) => b.taskId === task.id)
				.toSorted((a, b) => a.startAt - b.startAt);
			const taskBlock = taskBlocks.find((b) => b.taskId === task.id) ?? null;
			if (!plannedForTask.length && !taskBlock) continue;

			const estimateMinutes = taskBlock
				? getEstimateMinutesForBlock(taskBlock)
				: task.latestEstimateMinutes ?? DEFAULT_TASK_DURATION_MINUTES;

			const totalRecorded = getRecordedMinutesBefore(task.id, simulatedNow);
			let assignedRecordedMinutes = 0;
			let expectedFutureFromPlans = 0;

			const plannedStatuses = new Map<string, BlockTimeStatus>();

			for (const planned of plannedForTask) {
				const durationMinutes = Math.max(
					1,
					(planned.endAt - planned.startAt) / 60000
				);
				const recordedBeforeBlockEnds = getRecordedMinutesBefore(
					task.id,
					planned.endAt
				);
				const availableForBlock = Math.max(
					0,
					recordedBeforeBlockEnds - assignedRecordedMinutes
				);
				const assignedMinutes = Math.min(durationMinutes, availableForBlock);
				assignedRecordedMinutes += assignedMinutes;

				let remainingTimeMinutes: number;
				if (simulatedNow <= planned.startAt) {
					remainingTimeMinutes = durationMinutes;
				} else if (simulatedNow >= planned.endAt) {
					remainingTimeMinutes = 0;
				} else {
					remainingTimeMinutes = (planned.endAt - simulatedNow) / 60000;
				}

				const creditMinutes = Math.min(
					durationMinutes,
					assignedMinutes + remainingTimeMinutes
				);

				expectedFutureFromPlans += Math.max(0, creditMinutes - assignedMinutes);

				plannedStatuses.set(planned.id, {
					estimateMinutes: durationMinutes,
					recordedMinutesBefore: assignedMinutes,
					timeLeftMinutes: Math.max(0, durationMinutes - assignedMinutes),
				});
			}

			const effectiveRecorded = Math.min(
				estimateMinutes,
				totalRecorded + expectedFutureFromPlans
			);

			const taskStatus = taskBlock
				? {
						estimateMinutes,
						recordedMinutesBefore: effectiveRecorded,
						timeLeftMinutes: Math.max(0, estimateMinutes - effectiveRecorded),
				  }
				: null;

			statuses.set(task.id, { task: taskStatus, planned: plannedStatuses });
		}

		return statuses;
	});

	function getTaskTimeStatus(block: {
		taskId: string;
		startAt: number;
		endAt: number;
	}) {
		const cached = taskTimeStatuses.get(block.taskId)?.task;
		if (cached) return cached;

		const task = getTaskForBlock(block.taskId);
		const estimateMinutes = getEstimateMinutesForBlock(block);
		const recordedMinutesBefore = getRecordedMinutesBefore(
			block.taskId,
			block.startAt
		);
		const timeLeftMinutes = Math.max(
			0,
			estimateMinutes - recordedMinutesBefore
		);
		return { estimateMinutes, recordedMinutesBefore, timeLeftMinutes };
	}

	function getPlannedTimeStatus(block: PlannedBlockRecord) {
		if (!block.taskId) return null;
		const status = taskTimeStatuses.get(block.taskId)?.planned.get(block.id);
		return status ?? null;
	}

	return {
		// State getters
		get viewMode() {
			return viewMode;
		},
		get viewAnchor() {
			return viewAnchor;
		},
		get snapMinutes() {
			return snapMinutes;
		},
		get viewDays() {
			return viewDays;
		},
		get tasks() {
			return tasks;
		},
		get timeBlocks() {
			return timeBlocks;
		},
		get plannedBlocks() {
			return plannedBlocks;
		},
		get efficiencyBlocks() {
			return efficiencyBlocks;
		},
		get taskBlocks() {
			return taskBlocks;
		},
		get activeRecording() {
			return activeRecording;
		},
		get loading() {
			return loading;
		},
		get selection() {
			return selection;
		},
		get simulatedNow() {
			return simulatedNow;
		},
		get nowMs() {
			return nowMs;
		},
		get editingItem() {
			return editingItem;
		},
		get contextTaskId() {
			return contextTaskId;
		},
		get canStartTaskRecording() {
			return canStartTaskRecording;
		},
		get canRecord() {
			return canRecord;
		},

		// Actions
		loadData,
		navigate,
		goToToday,
		setViewMode,
		setSnapMinutes,
		toggleSnapMinutes,
		startRecording,
		startUnassignedRecording,
		stopRecording,
		finishTask,
		undoFinishTask,
		createTask,
		renameTask,
		updateTask,
		reorderInboxTasks,
		addTaskEstimate,
		deleteTask,
		createPlannedBlock,
		updatePlannedBlock,
		deletePlannedBlock,
		createEfficiencyBlock,
		updateEfficiencyBlock,
		deleteEfficiencyBlock,
		deleteRecordedBlock,
		createRecordedBlock,
		updateRecordedBlock,
		splitItem,
		selectItem,
		clearSelection,
		setSelection,
		deleteSelection,
		isSelected,
		getTaskForBlock,
		getTaskTimeStatus,
		getPlannedTimeStatus,
		handlePlayClick,
		handleUnassignedPlayClick,
		handleFinishClick,
	};
}

// Singleton instance
export const timelineStore = createTimelineStore();
