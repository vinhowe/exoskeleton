<script lang="ts">
	import { tick } from "svelte";
	import type {
		Task,
		TimeBlockRecord,
		PlannedBlockRecord,
		EfficiencyBlockRecord,
	} from "$lib/types";
	import {
		formatTime,
		formatDuration,
		msToDay,
		clampToScheduleRange,
	} from "$lib/utils/scheduleConfig";
	import { formatDayHeader } from "$lib/utils/dateFormat";
	import { getTaskColor } from "$lib/utils/colors";
	import { Play, X, Trash2, Check, Undo2 } from "@lucide/svelte";

	type SelectableItem =
		| { type: "planned"; id: string }
		| { type: "efficiency"; id: string }
		| { type: "recorded"; id: string }
		| { type: "task"; id: string };

	type Props = {
		placement?: "side" | "below";
		tasks: Task[];
		timeBlocks: TimeBlockRecord[];
		plannedBlocks: PlannedBlockRecord[];
		efficiencyBlocks: EfficiencyBlockRecord[];
		loading: boolean;
		selection: SelectableItem[];
		simulatedNow: number;
		nowMs: number;
		onselect: (item: SelectableItem, e: MouseEvent) => void;
		onstartrecording: (taskId: string) => void;
		oncreatetask: (title: string) => Promise<string | void>;
		onrenametask: (id: string, title: string) => Promise<void>;
		onfinishtask: (id: string) => Promise<void>;
		onundotask: (id: string) => Promise<void>;
		onupdatetask: (
			id: string,
			updates: {
				dueDay?: string | null;
				dueTime?: number | null;
			},
		) => Promise<void>;
		onaddestimate: (id: string, minutes: number) => Promise<void>;
		ondeletetask: (id: string) => Promise<void>;
		onupdateplannedblock: (
			id: string,
			updates: { task?: string; title?: string | null },
		) => Promise<void>;
		ondeleteplannedblock: (id: string) => Promise<void>;
		onupdateefficiencyblock: (
			id: string,
			updates: { task?: string | null; targetPercent?: number },
		) => Promise<void>;
		ondeleteefficiencyblock: (id: string) => Promise<void>;
		onupdaterecordedblock: (
			id: string,
			updates: { task?: string | null; name?: string | null },
		) => Promise<void>;
		onclearselection: () => void;
	};

	let {
		placement = "side",
		tasks,
		timeBlocks,
		plannedBlocks,
		efficiencyBlocks,
		loading,
		selection,
		simulatedNow,
		nowMs,
		onselect,
		onstartrecording,
		oncreatetask,
		onrenametask,
		onfinishtask,
		onundotask,
		onupdatetask,
		onaddestimate,
		ondeletetask,
		onupdateplannedblock,
		ondeleteplannedblock,
		onupdateefficiencyblock,
		ondeleteefficiencyblock,
		onupdaterecordedblock,
		onclearselection,
	}: Props = $props();

	// Local state for task creation
	let creatingTask = $state(false);
	let taskCreationConfirmed = $state(false);
	let newTaskName = $state("");
	let newTaskInputRef: HTMLInputElement | undefined = $state();
	let newEstimateInput = $state("");

	// Derived state
	const editingItem = $derived(selection.length === 1 ? selection[0] : null);

	const selectionSummary = $derived.by(() => {
		const counts: Record<string, number> = {};
		for (const item of selection)
			counts[item.type] = (counts[item.type] || 0) + 1;
		return Object.entries(counts)
			.map(([type, count]) => `${count} ${type}${count > 1 ? "s" : ""}`)
			.join(", ");
	});

	const activeTasks = $derived(tasks.filter((t) => !t.finishedAt));

	// Helpers
	function isSelected(item: SelectableItem): boolean {
		return selection.some((s) => s.type === item.type && s.id === item.id);
	}

	function formatDueLabel(task: Task): string | null {
		// Keep compact + non-truncating (shown in a right-side "fixed" slot).
		if (!task.dueDay && task.dueTime === null) return null;
		if (task.dueTime !== null) {
			const d = new Date(task.dueTime);
			const md = d.toLocaleDateString("en-US", {
				month: "short",
				day: "numeric",
			});
			const tm = d.toLocaleTimeString("en-US", {
				hour: "numeric",
				minute: "2-digit",
			});
			return `${md} ${tm}`;
		}
		if (task.dueDay) return formatDayHeader(task.dueDay);
		return null;
	}

	function getTaskForBlock(taskId: string | null): Task | null {
		if (!taskId) return null;
		return tasks.find((t) => t.id === taskId) ?? null;
	}

	function toDateValue(day: string | null): string {
		return day ?? "";
	}

	function toTimeValue(ms: number | null): string {
		if (ms === null) return "";
		const date = new Date(ms);
		return `${String(date.getHours()).padStart(2, "0")}:${String(
			date.getMinutes(),
		).padStart(2, "0")}`;
	}

	function timeStringToMs(day: string | null, time: string): number | null {
		if (!day || !time) return null;
		const date = new Date(`${day}T${time}`);
		return Number.isNaN(date.getTime()) ? null : date.getTime();
	}

	// Task creation handlers
	function startCreatingTask() {
		creatingTask = true;
		taskCreationConfirmed = false;
		newTaskName = "";
		tick().then(() => newTaskInputRef?.focus());
	}

	function cancelCreatingTask() {
		if (taskCreationConfirmed) return;
		creatingTask = false;
		newTaskName = "";
	}

	async function confirmCreatingTask() {
		taskCreationConfirmed = true;
		if (newTaskName.trim()) {
			await oncreatetask(newTaskName.trim());
		}
		creatingTask = false;
		newTaskName = "";
	}
</script>

<div
	class="{placement === 'side'
		? 'w-64 border-l border-neutral-800 bg-neutral-900 shrink-0'
		: 'w-full border-b border-neutral-800 bg-neutral-900 shrink-0 h-64'} flex flex-col"
>
	<!-- Tasks palette -->
	<div class="flex-1 overflow-y-auto">
		<div class="p-2 border-b border-neutral-800">
			<h2
				class="text-[10px] font-semibold text-neutral-500 uppercase tracking-wide mb-1"
			>
				Tasks
			</h2>
			{#if loading}
				<p class="text-[10px] text-neutral-500">Loading...</p>
			{:else if activeTasks.length === 0 && !creatingTask}
				<p class="text-[10px] text-neutral-500">No tasks</p>
			{:else}
				<div class="space-y-px">
					{#each activeTasks as task (task.id)}
						{@const color = getTaskColor(task.id)}
						{@const selected = isSelected({ type: "task", id: task.id })}
						{@const dueLabel = formatDueLabel(task)}
						<div
							role="button"
							tabindex="0"
							class="flex items-center gap-1.5 p-1 cursor-pointer hover:bg-neutral-800 transition-colors {selected
								? 'bg-neutral-800'
								: ''}"
							onclick={(e) => onselect({ type: "task", id: task.id }, e)}
							onkeydown={(e) => {
								if (e.key === "Enter" || e.key === " ")
									onselect(
										{ type: "task", id: task.id },
										e as unknown as MouseEvent,
									);
							}}
						>
							<div
								class="w-1.5 h-1.5 shrink-0"
								style="background: {color}"
							></div>
							<span
								class="text-[10px] flex-1 min-w-0 truncate {task.finishedAt
									? 'line-through text-neutral-500'
									: ''}">{task.title}</span
							>
							{#if dueLabel}
								<span
									class="text-[10px] text-neutral-400 shrink-0 whitespace-nowrap"
									>{dueLabel}</span
								>
							{/if}
							<button
								class="p-0.5 hover:bg-neutral-700 transition-colors shrink-0"
								onclick={(e) => {
									e.stopPropagation();
									onfinishtask(task.id);
								}}
							>
								<Check size={10} />
							</button>
							<button
								class="p-0.5 hover:bg-neutral-700 transition-colors shrink-0"
								onclick={(e) => {
									e.stopPropagation();
									onstartrecording(task.id);
								}}
							>
								<Play size={10} />
							</button>
						</div>
					{/each}
				</div>
			{/if}

			{#if creatingTask}
				<div class="mt-1">
					<input
						bind:this={newTaskInputRef}
						bind:value={newTaskName}
						class="w-full px-1.5 py-1 text-[10px] bg-neutral-800 border border-neutral-700 text-neutral-200 outline-none focus:border-neutral-500"
						placeholder="Task name..."
						onkeydown={(e) => {
							if (e.key === "Enter") confirmCreatingTask();
							if (e.key === "Escape") cancelCreatingTask();
						}}
						onblur={cancelCreatingTask}
					/>
				</div>
			{:else}
				<button
					class="w-full mt-1 p-1 text-[10px] text-neutral-400 border border-dashed border-neutral-700 hover:border-neutral-500 hover:text-neutral-300 transition-colors"
					onclick={startCreatingTask}
				>
					+ New Task
				</button>
			{/if}
		</div>

		<!-- Detail pane -->
		<div class="p-2">
			<h2
				class="text-[10px] font-semibold text-neutral-500 uppercase tracking-wide mb-1"
			>
				Details
			</h2>

			{#if selection.length === 0}
				<p class="text-[10px] text-neutral-500">Select an item</p>
			{:else if selection.length > 1}
				<div class="flex items-center justify-between">
					<p class="text-[10px] text-neutral-400">{selectionSummary}</p>
					<button
						class="p-0.5 hover:bg-neutral-700 transition-colors"
						onclick={onclearselection}
					>
						<X size={12} />
					</button>
				</div>
			{:else if editingItem}
				{#if editingItem.type === "task"}
					{@const task = tasks.find((t) => t.id === editingItem.id)}
					{#if task}
						<div class="space-y-2">
							<div>
								<label
									for="task-name-{task.id}"
									class="text-[9px] text-neutral-500 uppercase block mb-0.5"
									>Name</label
								>
								<input
									id="task-name-{task.id}"
									class="w-full px-1.5 py-1 text-[10px] bg-neutral-800 border border-neutral-700 text-neutral-200 outline-none focus:border-neutral-500"
									value={task.title}
									onchange={(e) =>
										onrenametask(task.id, (e.target as HTMLInputElement).value)}
								/>
							</div>
							<div class="flex items-center justify-between">
								<div>
									<span
										class="text-[9px] text-neutral-500 uppercase block mb-0.5"
										>Status</span
									>
									<p class="text-[10px]">
										{task.finishedAt ? "Finished" : task.status}
									</p>
								</div>
								{#if task.finishedAt}
									<button
										class="p-0.5 hover:bg-neutral-700 transition-colors"
										onclick={() => onundotask(task.id)}
									>
										<Undo2 size={12} />
									</button>
								{:else}
									<button
										class="p-0.5 hover:bg-neutral-700 transition-colors"
										onclick={() => onfinishtask(task.id)}
									>
										<Check size={12} />
									</button>
								{/if}
							</div>
							<div>
								<label
									class="text-[9px] text-neutral-500 uppercase block mb-0.5"
									for="task-date-{task.id}">Due Date</label
								>
								<input
									id="task-date-{task.id}"
									type="date"
									value={toDateValue(task.dueDay)}
									class="w-full px-1.5 py-1 text-[10px] bg-neutral-800 border border-neutral-700 text-neutral-200 outline-none focus:border-neutral-500"
									onchange={(e) => {
										const dayVal = (e.target as HTMLInputElement).value || null;
										const maybeTime = toTimeValue(task.dueTime);
										const nextDueTime =
											dayVal && maybeTime
												? timeStringToMs(dayVal, maybeTime)
												: null;
										onupdatetask(task.id, {
											dueDay: dayVal,
											dueTime: dayVal ? nextDueTime : null,
										});
									}}
								/>
							</div>
							<div>
								<label
									class="text-[9px] text-neutral-500 uppercase block mb-0.5"
									for="task-time-{task.id}">Due Time</label
								>
								<input
									id="task-time-{task.id}"
									type="time"
									value={toTimeValue(task.dueTime)}
									class="w-full px-1.5 py-1 text-[10px] bg-neutral-800 border border-neutral-700 text-neutral-200 outline-none focus:border-neutral-500"
									onchange={(e) => {
										const timeVal = (e.target as HTMLInputElement).value;
										const dayVal = task.dueDay ?? msToDay(Date.now());
										const dueMs = timeVal
											? timeStringToMs(dayVal, timeVal)
											: null;
										onupdatetask(task.id, {
											dueDay: timeVal ? dayVal : (task.dueDay ?? null),
											dueTime: timeVal ? dueMs : null,
										});
									}}
								/>
							</div>
							<div class="space-y-1">
								<label
									class="text-[9px] text-neutral-500 uppercase block"
									for="task-estimate-{task.id}">Estimate (minutes)</label
								>
								<div class="flex items-center gap-1">
									<input
										type="number"
										min="1"
										inputmode="numeric"
										id="task-estimate-{task.id}"
										bind:value={newEstimateInput}
										class="w-full px-1.5 py-1 text-[10px] bg-neutral-800 border border-neutral-700 text-neutral-200 outline-none focus:border-neutral-500"
										placeholder="Enter minutes"
									/>
									<button
										class="px-2 py-1 text-[10px] bg-neutral-800 border border-neutral-700 hover:border-neutral-500"
										onclick={() => {
											const mins = parseInt(newEstimateInput, 10);
											if (Number.isFinite(mins) && mins > 0) {
												onaddestimate(task.id, mins);
												newEstimateInput = "";
											}
										}}
									>
										Set
									</button>
								</div>
								<p class="text-[10px] text-neutral-500">
									Current estimate: {task.latestEstimateMinutes ?? "—"}m
								</p>
							</div>
							<button
								class="w-full p-1 text-[10px] flex items-center justify-center gap-1 bg-red-900/40 hover:bg-red-900/60 text-red-300 transition-colors"
								onclick={() => ondeletetask(task.id)}
							>
								<Trash2 size={10} /> Delete Task
							</button>
						</div>
					{/if}
				{:else if editingItem.type === "planned"}
					{@const block = plannedBlocks.find((b) => b.id === editingItem.id)}
					{#if block}
						<!-- {@const task = getTaskForBlock(block.taskId)} -->
						{@const startAt = clampToScheduleRange(block.startAt, block.day)}
						{@const endAt = clampToScheduleRange(block.endAt, block.day)}
						<div class="space-y-2">
							<div>
								<label
									for="planned-title-{block.id}"
									class="text-[9px] text-neutral-500 uppercase block mb-0.5"
									>Title (optional)</label
								>
								<input
									id="planned-title-{block.id}"
									class="w-full px-1.5 py-1 text-[10px] bg-neutral-800 border border-neutral-700 text-neutral-200 outline-none focus:border-neutral-500"
									value={block.title ?? ""}
									placeholder="Leave blank to use task title"
									onblur={(e) => {
										const raw = (e.target as HTMLInputElement).value;
										const next = raw.trim();
										onupdateplannedblock(block.id, {
											title: next ? next : null,
										});
									}}
								/>
							</div>
							<div>
								<label
									for="planned-task-{block.id}"
									class="text-[9px] text-neutral-500 uppercase block mb-0.5"
									>Task</label
								>
								<select
									id="planned-task-{block.id}"
									class="w-full px-1 py-1 text-[10px] bg-neutral-800 border border-neutral-700 text-neutral-200 outline-none"
									value={block.taskId ?? ""}
									onchange={(e) =>
										onupdateplannedblock(block.id, {
											task: (e.target as HTMLSelectElement).value || undefined,
										})}
								>
									<option value="">None</option>
									{#each tasks as t}
										<option value={t.id}>{t.title}</option>
									{/each}
								</select>
							</div>
							<div>
								<span class="text-[9px] text-neutral-500 uppercase block mb-0.5"
									>Time</span
								>
								<p class="text-[10px]">
									{formatTime(startAt)} – {formatTime(endAt)}
								</p>
							</div>
							<div>
								<span class="text-[9px] text-neutral-500 uppercase block mb-0.5"
									>Duration</span
								>
								<p class="text-[10px]">
									{formatDuration((endAt - startAt) / 60000)}
								</p>
							</div>
							<button
								class="w-full p-1 text-[10px] flex items-center justify-center gap-1 bg-red-900/40 hover:bg-red-900/60 text-red-400 transition-colors"
								onclick={() => ondeleteplannedblock(block.id)}
							>
								<Trash2 size={10} /> Delete
							</button>
						</div>
					{/if}
				{:else if editingItem.type === "efficiency"}
					{@const block = efficiencyBlocks.find((b) => b.id === editingItem.id)}
					{#if block}
						{@const startAt = clampToScheduleRange(block.startAt, block.day)}
						{@const endAt = clampToScheduleRange(block.endAt, block.day)}
						<div class="space-y-2">
							<div>
								<label
									for="efficiency-target-{block.id}"
									class="text-[9px] text-neutral-500 uppercase block mb-0.5"
									>Target (%)</label
								>
								<input
									id="efficiency-target-{block.id}"
									type="number"
									min="1"
									max="100"
									inputmode="numeric"
									class="w-full px-1.5 py-1 text-[10px] bg-neutral-800 border border-neutral-700 text-neutral-200 outline-none focus:border-neutral-500"
									value={String(block.targetPercent)}
									onchange={(e) => {
										const raw = parseInt(
											(e.target as HTMLInputElement).value,
											10,
										);
										if (!Number.isFinite(raw)) return;
										onupdateefficiencyblock(block.id, {
											targetPercent: Math.max(1, Math.min(100, raw)),
										});
									}}
								/>
							</div>
							<div>
								<label
									for="efficiency-task-{block.id}"
									class="text-[9px] text-neutral-500 uppercase block mb-0.5"
									>Task</label
								>
								<select
									id="efficiency-task-{block.id}"
									class="w-full px-1 py-1 text-[10px] bg-neutral-800 border border-neutral-700 text-neutral-200 outline-none"
									value={block.taskId ?? ""}
									onchange={(e) =>
										onupdateefficiencyblock(block.id, {
											task: (e.target as HTMLSelectElement).value || null,
										})}
								>
									<option value="">Any task</option>
									{#each tasks as t}
										<option value={t.id}>{t.title}</option>
									{/each}
								</select>
							</div>
							<div>
								<span class="text-[9px] text-neutral-500 uppercase block mb-0.5"
									>Time</span
								>
								<p class="text-[10px]">
									{formatTime(startAt)} – {formatTime(endAt)}
								</p>
							</div>
							<div>
								<span class="text-[9px] text-neutral-500 uppercase block mb-0.5"
									>Duration</span
								>
								<p class="text-[10px]">
									{formatDuration((endAt - startAt) / 60000)}
								</p>
							</div>
							<button
								class="w-full p-1 text-[10px] flex items-center justify-center gap-1 bg-red-900/40 hover:bg-red-900/60 text-red-400 transition-colors"
								onclick={() => ondeleteefficiencyblock(block.id)}
							>
								<Trash2 size={10} /> Delete
							</button>
						</div>
					{/if}
				{:else if editingItem.type === "recorded"}
					{@const block = timeBlocks.find((b) => b.id === editingItem.id)}
					{#if block}
						{@const task = getTaskForBlock(block.taskId)}
						{@const day = msToDay(block.startAt)}
						{@const startAt = clampToScheduleRange(block.startAt, day)}
						{@const endAt = clampToScheduleRange(block.endAt ?? nowMs, day)}
						<div class="space-y-2">
							<div>
								<label
									for="recording-name-{block.id}"
									class="text-[9px] text-neutral-500 uppercase block mb-0.5"
									>Name</label
								>
								<input
									id="recording-name-{block.id}"
									class="w-full px-1.5 py-1 text-[10px] bg-neutral-800 border border-neutral-700 text-neutral-200 outline-none focus:border-neutral-500"
									value={block.name ?? ""}
									placeholder="Untitled recording"
									onchange={(e) =>
										onupdaterecordedblock(block.id, {
											name: (e.target as HTMLInputElement).value || null,
										})}
								/>
							</div>
							<div>
								<label
									for="recording-task-{block.id}"
									class="text-[9px] text-neutral-500 uppercase block mb-0.5"
									>Task</label
								>
								<select
									id="recording-task-{block.id}"
									class="w-full px-1 py-1 text-[10px] bg-neutral-800 border border-neutral-700 text-neutral-200 outline-none"
									value={block.taskId ?? ""}
									onchange={(e) =>
										onupdaterecordedblock(block.id, {
											task: (e.target as HTMLSelectElement).value || null,
										})}
								>
									<option value="">None</option>
									{#each tasks as t}
										<option value={t.id}>{t.title}</option>
									{/each}
								</select>
							</div>
							<div>
								<span class="text-[9px] text-neutral-500 uppercase block mb-0.5"
									>Type</span
								>
								<p class="text-[10px]">
									Recording {block.endAt === null ? "(Active)" : ""}
								</p>
							</div>
							<div>
								<span class="text-[9px] text-neutral-500 uppercase block mb-0.5"
									>Time</span
								>
								<p class="text-[10px]">
									{formatTime(startAt)} – {formatTime(endAt)}
								</p>
							</div>
							<div>
								<span class="text-[9px] text-neutral-500 uppercase block mb-0.5"
									>Duration</span
								>
								<p class="text-[10px]">
									{formatDuration((endAt - startAt) / 60000)}
								</p>
							</div>
						</div>
					{/if}
				{/if}
			{/if}
		</div>
	</div>
</div>
