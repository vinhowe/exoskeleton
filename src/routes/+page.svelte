<script lang="ts">
	import { onMount, untrack } from "svelte";
	import {
		timelineStore,
		type SelectableItem,
	} from "$lib/stores/timelineStore.svelte";
	import {
		SCHEDULE_START_HOUR,
		SCHEDULE_HOURS,
		HOUR_HEIGHT_PX,
		TOTAL_HEIGHT_PX,
		clampToScheduleRange,
		msToPixels,
		msToDay,
		formatHour,
	} from "$lib/utils/scheduleConfig";
	import {
		createTimelineInteractions,
		type BlockCreation,
		type SelectionBox,
		type Tool,
		normalizeBox,
		boxesOverlap,
	} from "$lib/ui/useTimelineInteractions";
	import PlannedBlock from "$lib/components/PlannedBlock.svelte";
	import EfficiencyBlock from "$lib/components/EfficiencyBlock.svelte";
	import RecordedBlock from "$lib/components/RecordedBlock.svelte";
	import TaskBlock from "$lib/components/TaskBlock.svelte";
	import TasksSidebar from "$lib/components/TasksSidebar.svelte";
	import TimelineHeader from "$lib/components/TimelineHeader.svelte";
	import TasksTab from "$lib/components/TasksTab.svelte";
	import { getTaskColor } from "$lib/utils/colors";
	import { formatDayHeader } from "$lib/utils/dateFormat";
	import {
		MousePointer2,
		Scissors,
		Clock,
		CalendarClock,
		Gauge,
		ListChecks,
		Check,
		Undo2,
	} from "@lucide/svelte";

	// Destructure store for convenience
	const store = timelineStore;

	type AppTab = "calendar" | "tasks";
	let activeTab = $state<AppTab>("calendar");

	// Tools (local UI state)
	let activeTool = $state<Tool>("select");

	// Selection box state (local UI state for drag selection)
	let isSelecting = $state(false);
	let selectionBox = $state<SelectionBox | null>(null);

	// Computed selection preview during drag
	const selectionPreview = $derived.by(() => {
		if (!selectionBox || !gridRef) return [];
		const box = normalizeBox(selectionBox);
		const preview: SelectableItem[] = [];
		const colWidth = gridRef.clientWidth / store.viewDays.length;

		for (const block of store.plannedBlocks) {
			const pos = getBlockPosition({ type: "planned", id: block.id });
			const dayIndex = store.viewDays.indexOf(pos?.day ?? block.day);
			if (dayIndex === -1) continue;
			const blockLeft = dayIndex * colWidth;
			const blockRight = (dayIndex + 1) * colWidth;
			const blockTop = msToPixels(pos?.startAt ?? block.startAt);
			const blockBottom = msToPixels(pos?.endAt ?? block.endAt);
			if (
				boxesOverlap(box, {
					left: blockLeft,
					right: blockRight,
					top: blockTop,
					bottom: blockBottom,
				})
			) {
				preview.push({ type: "planned", id: block.id });
			}
		}

		for (const block of store.efficiencyBlocks) {
			const pos = getBlockPosition({ type: "efficiency", id: block.id });
			const dayIndex = store.viewDays.indexOf(pos?.day ?? block.day);
			if (dayIndex === -1) continue;
			const blockLeft = dayIndex * colWidth;
			const blockRight = (dayIndex + 1) * colWidth;
			const blockTop = msToPixels(pos?.startAt ?? block.startAt);
			const blockBottom = msToPixels(pos?.endAt ?? block.endAt);
			if (
				boxesOverlap(box, {
					left: blockLeft,
					right: blockRight,
					top: blockTop,
					bottom: blockBottom,
				})
			) {
				preview.push({ type: "efficiency", id: block.id });
			}
		}

		for (const block of store.timeBlocks) {
			const day = msToDay(block.startAt);
			const dayIndex = store.viewDays.indexOf(day);
			if (dayIndex === -1) continue;
			const blockLeft = dayIndex * colWidth;
			const blockRight = (dayIndex + 1) * colWidth;
			const blockTop = msToPixels(block.startAt);
			const blockBottom = msToPixels(block.endAt ?? store.nowMs);
			if (
				boxesOverlap(box, {
					left: blockLeft,
					right: blockRight,
					top: blockTop,
					bottom: blockBottom,
				})
			) {
				preview.push({ type: "recorded", id: block.id });
			}
		}

		for (const taskBlock of store.taskBlocks) {
			const dayIndex = store.viewDays.indexOf(taskBlock.day);
			if (dayIndex === -1) continue;
			const blockLeft = dayIndex * colWidth;
			const blockRight = (dayIndex + 1) * colWidth;
			const blockTop = msToPixels(taskBlock.startAt);
			const blockBottom = msToPixels(taskBlock.endAt);
			if (
				boxesOverlap(box, {
					left: blockLeft,
					right: blockRight,
					top: blockTop,
					bottom: blockBottom,
				})
			) {
				preview.push({ type: "task", id: taskBlock.id });
			}
		}

		return preview;
	});

	// Block creation state (local UI state)
	let isCreatingBlock = $state(false);
	let blockCreation = $state<BlockCreation | null>(null);

	// Drag state for moving blocks (local UI state)
	let isDragging = $state(false);
	let draggedItems = $state<SelectableItem[]>([]);
	let dragOffset = $state({ x: 0, y: 0 });
	let dragDelta = $state({ dayDelta: 0, timeDeltaMs: 0 });
	let initialPositions = $state<
		Map<string, { day: string; startAt: number; endAt: number }>
	>(new Map());
	let isCopyDrag = $state(false);
	let cursorTarget = $state<{ day: string; startAt: number } | null>(null);
	let hoverTarget = $state<{ day: string; ms: number } | null>(null);

	// Resize state (local UI state)
	let resizingItem = $state<{
		item: SelectableItem;
		edge: "top" | "bottom";
		initialTime: number;
		previewTime: number | null;
	} | null>(null);
	let resizeStartY = $state(0);

	// Timeline refs
	let timelineRef: HTMLDivElement | undefined = $state();
	let gridRef: HTMLDivElement | undefined = $state();

	// Elapsed time ticker
	let elapsedTime = $state(0);
	let tickInterval: ReturnType<typeof setInterval> | null = null;

	const {
		handleKeyDown,
		handleTimelineMouseDown,
		handleTimelineMouseMove,
		handleTimelineMouseUp,
		handleBlockClick,
		handleBlockMouseDown,
		handleResizeStart,
		isInPreview,
		getBlockPosition,
	} = createTimelineInteractions({
		store,
		refs: {
			getTimelineRef: () => timelineRef,
			getGridRef: () => gridRef,
		},
		state: {
			activeTool: { get: () => activeTool, set: (v) => (activeTool = v) },
			isSelecting: { get: () => isSelecting, set: (v) => (isSelecting = v) },
			selectionBox: { get: () => selectionBox, set: (v) => (selectionBox = v) },
			isCreatingBlock: {
				get: () => isCreatingBlock,
				set: (v) => (isCreatingBlock = v),
			},
			blockCreation: {
				get: () => blockCreation,
				set: (v) => (blockCreation = v),
			},
			isDragging: { get: () => isDragging, set: (v) => (isDragging = v) },
			draggedItems: { get: () => draggedItems, set: (v) => (draggedItems = v) },
			dragOffset: { get: () => dragOffset, set: (v) => (dragOffset = v) },
			dragDelta: { get: () => dragDelta, set: (v) => (dragDelta = v) },
			initialPositions: {
				get: () => initialPositions,
				set: (v) => (initialPositions = v),
			},
			dragIsCopy: { get: () => isCopyDrag, set: (v) => (isCopyDrag = v) },
			cursorTarget: { get: () => cursorTarget, set: (v) => (cursorTarget = v) },
			hoverTarget: { get: () => hoverTarget, set: (v) => (hoverTarget = v) },
			resizingItem: { get: () => resizingItem, set: (v) => (resizingItem = v) },
			resizeStartY: { get: () => resizeStartY, set: (v) => (resizeStartY = v) },
		},
		getSelectionPreview: () => selectionPreview,
		getSimulatedNow: () => store.simulatedNow,
	});

	$effect(() => {
		const recording = store.activeRecording;
		if (recording) {
			const updateElapsed = () => {
				elapsedTime = store.simulatedNow - recording.startAt;
			};
			updateElapsed();
			tickInterval = setInterval(updateElapsed, 1000);
			return () => {
				if (tickInterval) clearInterval(tickInterval);
			};
		} else {
			elapsedTime = 0;
		}
	});

	// Load data on mount
	onMount(() => {
		store.loadData();
	});

	// Reload data when view changes
	$effect(() => {
		const _ = store.viewDays;
		untrack(() => {
			if (!store.loading) store.loadData();
		});
	});

	// Current time position
	const currentTimeTop = $derived(msToPixels(store.simulatedNow));
	const currentTimeVisible = $derived(
		currentTimeTop >= 0 && currentTimeTop <= TOTAL_HEIGHT_PX,
	);

	function snapToNearest15mLocal(ms: number, day: string) {
		const d = new Date(ms);
		d.setSeconds(0, 0);
		const m = d.getMinutes();
		const snapped = Math.round(m / 15) * 15;
		// Special-case: don't allow snapping up to 60 minutes (which becomes 12:00am next day).
		if (snapped === 60) {
			d.setMinutes(59);
		} else {
			d.setMinutes(snapped);
		}
		return clampToScheduleRange(d.getTime(), day);
	}

	const lastRecording = $derived.by(() => {
		const finished = store.timeBlocks.filter((b) => b.endAt !== null);
		if (finished.length === 0) return null;
		return finished.toSorted((a, b) => (b.endAt ?? 0) - (a.endAt ?? 0))[0];
	});

	const activeRecordingTask = $derived(
		store.getTaskForBlock(store.activeRecording?.taskId ?? null),
	);
	const recordingContextTask = $derived(
		store.getTaskForBlock(store.contextTaskId),
	);

	async function handleRenameRecording(id: string, name: string | null) {
		const trimmed = name?.trim() ?? "";
		await store.updateRecordedBlock(id, {
			name: trimmed === "" ? null : trimmed,
		});
	}

	function getFloatingTasksForDay(day: string) {
		const dayTasks = store.tasks.filter((t) => t.dueDay === day);
		return {
			active: dayTasks.filter((t) => !t.finishedAt),
			done: dayTasks.filter((t) => t.finishedAt),
		};
	}
</script>

<svelte:window
	onmousemove={handleTimelineMouseMove}
	onmouseup={handleTimelineMouseUp}
	onkeydown={handleKeyDown}
/>

<div
	class="h-screen flex bg-neutral-950 text-neutral-200 overflow-hidden select-none"
>
	<!-- Main Content -->
	<div class="flex-1 flex flex-col overflow-hidden">
		<!-- Header -->
		<TimelineHeader
			{activeTab}
			viewAnchor={store.viewAnchor}
			viewMode={store.viewMode}
			activeRecording={store.activeRecording}
			{activeRecordingTask}
			{lastRecording}
			{recordingContextTask}
			{elapsedTime}
			canStartTaskRecording={store.canStartTaskRecording}
			ontabchange={(tab) => (activeTab = tab)}
			onnavigate={store.navigate}
			ongotoday={store.goToToday}
			onviewmodechange={store.setViewMode}
			onplayclick={store.handlePlayClick}
			onstartunassignedclick={store.handleUnassignedPlayClick}
			onfinishclick={store.handleFinishClick}
			onrenamerecording={handleRenameRecording}
		/>

		{#if activeTab === "calendar"}
			<!-- Tools (moved below header so tab switching doesn't shift layout) -->
			<div
				class="border-b border-neutral-800 bg-neutral-900 px-2 py-1 flex items-center gap-1 shrink-0"
			>
				<button
					class="h-7 px-2 inline-flex items-center gap-1 transition-colors outline-none {activeTool ===
					'select'
						? 'bg-neutral-700 text-white'
						: 'text-neutral-400 hover:text-white hover:bg-neutral-800'}"
					onclick={() => (activeTool = "select")}
					title="Select (V)"
				>
					<MousePointer2 size={14} />
					<span
						class="text-[9px] leading-none px-1 py-0.5 rounded bg-neutral-800 text-neutral-400"
						>V</span
					>
				</button>
				<button
					class="h-7 px-2 inline-flex items-center gap-1 transition-colors outline-none {activeTool ===
					'split'
						? 'bg-neutral-700 text-white'
						: 'text-neutral-400 hover:text-white hover:bg-neutral-800'}"
					onclick={() => (activeTool = "split")}
					title="Split Tool (S)"
				>
					<Scissors size={14} />
					<span
						class="text-[9px] leading-none px-1 py-0.5 rounded bg-neutral-800 text-neutral-400"
						>S</span
					>
				</button>
				<button
					class="h-7 px-2 inline-flex items-center gap-1 transition-colors outline-none {activeTool ===
					'planned'
						? 'bg-neutral-700 text-white'
						: 'text-neutral-400 hover:text-white hover:bg-neutral-800'}"
					onclick={() => (activeTool = "planned")}
					title="Draw Planned Block (P)"
				>
					<CalendarClock size={14} />
					<span
						class="text-[9px] leading-none px-1 py-0.5 rounded bg-neutral-800 text-neutral-400"
						>P</span
					>
				</button>
				<button
					class="h-7 px-2 inline-flex items-center gap-1 transition-colors outline-none {activeTool ===
					'efficiency'
						? 'bg-neutral-700 text-white'
						: 'text-neutral-400 hover:text-white hover:bg-neutral-800'}"
					onclick={() => (activeTool = "efficiency")}
					title="Draw Efficiency Block (E)"
				>
					<Gauge size={14} />
					<span
						class="text-[9px] leading-none px-1 py-0.5 rounded bg-neutral-800 text-neutral-400"
						>E</span
					>
				</button>
				<button
					class="h-7 px-2 inline-flex items-center gap-1 transition-colors outline-none {activeTool ===
					'recorded'
						? 'bg-neutral-700 text-white'
						: 'text-neutral-400 hover:text-white hover:bg-neutral-800'}"
					onclick={() => (activeTool = "recorded")}
					title="Draw Recorded Block (R)"
				>
					<Clock size={14} />
					<span
						class="text-[9px] leading-none px-1 py-0.5 rounded bg-neutral-800 text-neutral-400"
						>R</span
					>
				</button>
				<button
					class="h-7 px-2 inline-flex items-center gap-1 transition-colors outline-none {activeTool ===
					'task'
						? 'bg-neutral-700 text-white'
						: 'text-neutral-400 hover:text-white hover:bg-neutral-800'}"
					onclick={() => (activeTool = "task")}
					title="Place Task Block"
				>
					<ListChecks size={14} />
					<span
						class="text-[9px] leading-none px-1 py-0.5 rounded bg-neutral-800 text-neutral-400"
						>T</span
					>
				</button>

				<div class="flex-1"></div>

				<button
					class="h-7 px-2 inline-flex items-center transition-colors outline-none text-[10px] leading-none {store.snapMinutes ===
					15
						? 'bg-neutral-700 text-white'
						: 'text-neutral-400 hover:text-white hover:bg-neutral-800'}"
					onclick={store.toggleSnapMinutes}
					title="Toggle snap interval (5m / 15m)"
				>
					Snap {store.snapMinutes}m
				</button>
			</div>
		{/if}

		<!-- Timeline + Sidebar -->
		<div class="flex flex-1 overflow-hidden">
			{#if activeTab === "calendar"}
				<!-- Timeline -->
				<div class="flex-1 flex flex-col overflow-hidden">
					<!-- Day headers -->
					<div class="flex border-b border-neutral-800 shrink-0">
						<div class="w-10 shrink-0"></div>
						{#each store.viewDays as day}
							<div
								class="flex-1 min-w-0 text-center py-1 text-[10px] text-neutral-400 border-l border-neutral-800 first:border-l-0"
							>
								{formatDayHeader(day)}
							</div>
						{/each}
					</div>

					<!-- Tasks without time -->
					<div
						class="flex border-b border-neutral-800/70 bg-neutral-900/60 shrink-0"
					>
						<div class="w-10 shrink-0"></div>
						{#each store.viewDays as day}
							{@const dayTasks = getFloatingTasksForDay(day)}
							<div
								class="flex-1 min-w-0 border-l border-neutral-800/50 first:border-l-0 px-1 py-1 space-y-1"
							>
								{#if dayTasks.active.length === 0 && dayTasks.done.length === 0}
									<p class="text-[10px] text-neutral-600">No tasks</p>
								{/if}
								{#each dayTasks.active as task (task.id)}
									{@const color = getTaskColor(task.id)}
									<div
										class="flex items-center gap-1 text-[10px] cursor-pointer hover:bg-neutral-800/60 px-1 py-0.5 rounded min-w-0 shrink"
										role="button"
										tabindex="0"
										onclick={() =>
											store.setSelection([{ type: "task", id: task.id }])}
										onkeydown={(e) => {
											if (e.key === "Enter" || e.key === " ")
												store.setSelection([{ type: "task", id: task.id }]);
										}}
									>
										<div
											class="w-1.5 h-1.5 rounded-sm shrink-0"
											style={`background: ${color};`}
										></div>
										<span class="flex-1 min-w-0 truncate">{task.title}</span>
										<button
											class="p-0.5 hover:bg-neutral-700 rounded transition-colors"
											onclick={(e) => {
												e.stopPropagation();
												store.finishTask(task.id);
											}}
										>
											<Check size={10} />
										</button>
									</div>
								{/each}
								{#each dayTasks.done as task (task.id)}
									{@const color = getTaskColor(task.id)}
									<div
										class="flex items-center gap-1 text-[10px] cursor-pointer px-1 py-0.5 rounded text-neutral-500 bg-neutral-900/80"
										role="button"
										tabindex="0"
										onclick={() =>
											store.setSelection([{ type: "task", id: task.id }])}
										onkeydown={(e) => {
											if (e.key === "Enter" || e.key === " ")
												store.setSelection([{ type: "task", id: task.id }]);
										}}
									>
										<div
											class="w-1.5 h-1.5 rounded-sm shrink-0 opacity-50"
											style={`background: ${color};`}
										></div>
										<span class="flex-1 min-w-0 truncate line-through"
											>{task.title}</span
										>
										<button
											class="p-0.5 hover:bg-neutral-800 rounded transition-colors"
											onclick={(e) => {
												e.stopPropagation();
												store.undoFinishTask(task.id);
											}}
										>
											<Undo2 size={10} />
										</button>
									</div>
								{/each}
							</div>
						{/each}
					</div>

					<!-- Scrollable timeline -->
					<div class="flex-1 overflow-y-auto overflow-x-hidden">
						<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
						<div
							class="flex relative"
							role="application"
							aria-label="Timeline grid"
							style="height: {TOTAL_HEIGHT_PX}px"
							bind:this={timelineRef}
							onmousedown={handleTimelineMouseDown}
						>
							<!-- Hour labels -->
							<div class="w-10 shrink-0 relative">
								{#each Array(SCHEDULE_HOURS) as _, i}
									<div
										class="absolute right-1 text-[9px] text-neutral-500 -translate-y-1/2"
										style="top: {i * HOUR_HEIGHT_PX}px"
									>
										{formatHour(SCHEDULE_START_HOUR + i)}
									</div>
								{/each}
							</div>

							<!-- Timeline grid -->
							<div class="flex-1 relative" bind:this={gridRef}>
								<!-- Grid lines -->
								{#each Array(SCHEDULE_HOURS) as _, i}
									<div
										class="absolute w-full border-t border-neutral-800/50"
										style="top: {i * HOUR_HEIGHT_PX}px"
									></div>
								{/each}

								<!-- Day columns -->
								{#each store.viewDays as day, dayIndex}
									<div
										class="absolute top-0 bottom-0 border-l border-neutral-800/50 first:border-l-0"
										style="left: {(dayIndex / store.viewDays.length) *
											100}%; width: {100 / store.viewDays.length}%"
									>
										<!-- Efficiency blocks -->
										{#each store.efficiencyBlocks.filter((b) => {
											const pos = getBlockPosition( { type: "efficiency", id: b.id }, );
											return pos ? pos.day === day : b.day === day;
										}) as block (block.id)}
											<EfficiencyBlock
												{block}
												position={getBlockPosition({
													type: "efficiency",
													id: block.id,
												})}
												simulatedNow={store.simulatedNow}
												nowMs={store.nowMs}
												timeBlocks={store.timeBlocks}
												task={store.getTaskForBlock(block.taskId)}
												selected={store.isSelected({
													type: "efficiency",
													id: block.id,
												})}
												previewing={isInPreview({
													type: "efficiency",
													id: block.id,
												})}
												onclick={(e) =>
													handleBlockClick(e, {
														type: "efficiency",
														id: block.id,
													})}
												onmousedown={(e) =>
													handleBlockMouseDown(e, {
														type: "efficiency",
														id: block.id,
													})}
												onresizestart={(e, edge) =>
													handleResizeStart(
														e,
														{ type: "efficiency", id: block.id },
														edge,
													)}
											/>
										{/each}

										<!-- Planned blocks -->
										{#each store.plannedBlocks.filter((b) => {
											const pos = getBlockPosition( { type: "planned", id: b.id }, );
											return pos ? pos.day === day : b.day === day;
										}) as block (block.id)}
											<PlannedBlock
												{block}
												position={getBlockPosition({
													type: "planned",
													id: block.id,
												})}
												timeStatus={store.getPlannedTimeStatus(block)}
												task={store.getTaskForBlock(block.taskId)}
												selected={store.isSelected({
													type: "planned",
													id: block.id,
												})}
												previewing={isInPreview({
													type: "planned",
													id: block.id,
												})}
												onclick={(e) =>
													handleBlockClick(e, {
														type: "planned",
														id: block.id,
													})}
												onmousedown={(e) =>
													handleBlockMouseDown(e, {
														type: "planned",
														id: block.id,
													})}
												onresizestart={(e, edge) =>
													handleResizeStart(
														e,
														{ type: "planned", id: block.id },
														edge,
													)}
											/>
										{/each}

										<!-- Task blocks -->
										{#each store.taskBlocks.filter((b) => {
											const pos = getBlockPosition({ type: "task", id: b.id });
											return pos ? pos.day === day : b.day === day;
										}) as block (block.id)}
											{@const task = store.getTaskForBlock(block.taskId)}
											<TaskBlock
												{block}
												position={getBlockPosition({
													type: "task",
													id: block.id,
												})}
												{task}
												timeStatus={store.getTaskTimeStatus(block)}
												selected={store.isSelected({
													type: "task",
													id: block.id,
												})}
												previewing={isInPreview({ type: "task", id: block.id })}
												topResizable={true}
												bottomResizable={true}
												onclick={(e) =>
													handleBlockClick(e, { type: "task", id: block.id })}
												onmousedown={(e) =>
													handleBlockMouseDown(e, {
														type: "task",
														id: block.id,
													})}
												onresizestart={(e, edge) =>
													handleResizeStart(
														e,
														{ type: "task", id: block.id },
														edge,
													)}
												oncomplete={() => task && store.finishTask(task.id)}
												onundo={() => task && store.undoFinishTask(task.id)}
												onplay={() => task && store.startRecording(task.id)}
											/>
										{/each}

										<!-- Recorded blocks -->
										{#each store.timeBlocks.filter((b) => {
											const pos = getBlockPosition( { type: "recorded", id: b.id }, );
											return pos ? pos.day === day : msToDay(b.startAt) === day;
										}) as block (block.id)}
											<RecordedBlock
												{block}
												position={getBlockPosition({
													type: "recorded",
													id: block.id,
												})}
												nowMs={store.nowMs}
												task={store.getTaskForBlock(block.taskId)}
												selected={store.isSelected({
													type: "recorded",
													id: block.id,
												})}
												previewing={isInPreview({
													type: "recorded",
													id: block.id,
												})}
												onclick={(e) =>
													handleBlockClick(e, {
														type: "recorded",
														id: block.id,
													})}
												onmousedown={(e) =>
													handleBlockMouseDown(e, {
														type: "recorded",
														id: block.id,
													})}
												onresizestart={(e, edge) =>
													handleResizeStart(
														e,
														{ type: "recorded", id: block.id },
														edge,
													)}
											/>
										{/each}
									</div>
								{/each}

								<!-- Current time indicator -->
								{#if currentTimeVisible}
									{@const today = msToDay(Date.now())}
									{@const todayIndex = store.viewDays.indexOf(today)}
									{#if todayIndex !== -1}
										<div
											class="absolute h-px bg-red-500 pointer-events-none z-10 animate-pulse"
											style="top: {currentTimeTop}px; left: {(todayIndex /
												store.viewDays.length) *
												100}%; width: {100 / store.viewDays.length}%"
										></div>
									{/if}
								{/if}

								<!-- Hover cursor / Split (cut) cursor -->
								{#if activeTool === "split"}
									{#if cursorTarget}
										{@const dayIndex = store.viewDays.indexOf(cursorTarget.day)}
										{@const top = msToPixels(cursorTarget.startAt)}
										{#if dayIndex !== -1 && top >= 0 && top <= TOTAL_HEIGHT_PX}
											<div
												class="absolute pointer-events-none z-20 border-t border-dotted border-white/60"
												style="top: {top}px; left: {(dayIndex /
													store.viewDays.length) *
													100}%; width: {100 / store.viewDays.length}%"
											></div>
										{/if}
									{/if}
								{:else if hoverTarget}
									{@const dayIndex = store.viewDays.indexOf(hoverTarget.day)}
									{@const snappedMs = snapToNearest15mLocal(
										hoverTarget.ms,
										hoverTarget.day,
									)}
									{@const top = msToPixels(snappedMs)}
									{#if dayIndex !== -1 && top >= 0 && top <= TOTAL_HEIGHT_PX}
										<div
											class="absolute h-px bg-white/20 pointer-events-none z-10"
											style="top: {top}px; left: {(dayIndex /
												store.viewDays.length) *
												100}%; width: {100 / store.viewDays.length}%"
										></div>
									{/if}
								{/if}

								<!-- Block creation preview -->
								{#if isCreatingBlock && blockCreation}
									{@const dayIndex = store.viewDays.indexOf(blockCreation.day)}
									{@const minY = Math.min(
										blockCreation.startY,
										blockCreation.endY,
									)}
									{@const maxY = Math.max(
										blockCreation.startY,
										blockCreation.endY,
									)}
									<div
										class="absolute pointer-events-none border {activeTool ===
										'planned'
											? 'border-dashed border-blue-500 bg-blue-500/10'
											: 'bg-blue-500/20'}"
										style="left: {(dayIndex / store.viewDays.length) *
											100}%; width: {100 /
											store.viewDays.length}%; top: {minY}px; height: {Math.max(
											maxY - minY,
											2,
										)}px;"
									></div>
								{/if}

								<!-- Selection box -->
								{#if selectionBox}
									{@const box = normalizeBox(selectionBox)}
									<div
										class="absolute border border-blue-500 bg-blue-500/10 pointer-events-none"
										style="left: {box.left}px; top: {box.top}px; width: {box.right -
											box.left}px; height: {box.bottom - box.top}px;"
									></div>
								{/if}
							</div>
						</div>
					</div>
				</div>
			{:else}
				<TasksTab
					tasks={store.tasks}
					loading={store.loading}
					selection={store.selection}
					onselect={(item, e) => handleBlockClick(e, item)}
					oncreatetask={store.createTask}
					onreorderinbox={store.reorderInboxTasks}
					onfinishtask={store.finishTask}
					onundotask={store.undoFinishTask}
					ondeletetask={store.deleteTask}
				/>
			{/if}

			<!-- Right sidebar -->
			<TasksSidebar
				tasks={store.tasks}
				timeBlocks={store.timeBlocks}
				plannedBlocks={store.plannedBlocks}
				efficiencyBlocks={store.efficiencyBlocks}
				loading={store.loading}
				selection={store.selection}
				simulatedNow={store.simulatedNow}
				nowMs={store.nowMs}
				onselect={(item, e) => handleBlockClick(e, item)}
				onstartrecording={store.startRecording}
				oncreatetask={store.createTask}
				onrenametask={store.renameTask}
				onfinishtask={store.finishTask}
				onundotask={store.undoFinishTask}
				onupdatetask={store.updateTask}
				onaddestimate={(id, minutes) => store.addTaskEstimate(id, minutes)}
				ondeletetask={store.deleteTask}
				onupdateplannedblock={store.updatePlannedBlock}
				ondeleteplannedblock={store.deletePlannedBlock}
				onupdateefficiencyblock={store.updateEfficiencyBlock}
				ondeleteefficiencyblock={store.deleteEfficiencyBlock}
				onupdaterecordedblock={store.updateRecordedBlock}
				onclearselection={store.clearSelection}
			/>
		</div>
	</div>
</div>
