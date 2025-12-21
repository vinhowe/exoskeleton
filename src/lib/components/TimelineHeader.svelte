<script lang="ts">
	import { tick } from "svelte";
	import type { Task, TimeBlockRecord } from "$lib/types";
	import { getTaskColor } from "$lib/utils/colors";
	import { formatDayHeader } from "$lib/utils/dateFormat";
	import {
		Play,
		Circle,
		Square,
		Check,
		ChevronLeft,
		ChevronRight,
	} from "@lucide/svelte";

	type ViewMode = "day" | "week" | "tenday";
	type AppTab = "calendar" | "tasks";

	type Props = {
		activeTab: AppTab;
		viewAnchor: string;
		viewMode: ViewMode;
		activeRecording: TimeBlockRecord | null;
		activeRecordingTask: Task | null;
		lastRecording: TimeBlockRecord | null;
		recordingContextTask: Task | null;
		elapsedTime: number;
		canStartTaskRecording: boolean;
		ontabchange: (tab: AppTab) => void;
		onnavigate: (direction: -1 | 1) => void;
		ongotoday: () => void;
		onviewmodechange: (mode: ViewMode) => void;
		onplayclick: () => void;
		onstartunassignedclick: () => void;
		onfinishclick: () => void;
		onrenamerecording: (id: string, name: string | null) => void;
	};

	let {
		activeTab,
		viewAnchor,
		viewMode,
		activeRecording,
		activeRecordingTask,
		lastRecording,
		recordingContextTask,
		elapsedTime,
		canStartTaskRecording,
		ontabchange = () => {},
		onnavigate,
		ongotoday,
		onviewmodechange,
		onplayclick,
		onstartunassignedclick,
		onfinishclick,
		onrenamerecording,
	}: Props = $props();

	let isEditingName = $state(false);
	let nameDraft = $state("");
	let editingRecordingId = $state<string | null>(null);
	let nameInputRef = $state<HTMLInputElement | undefined>();
	let nameWidth = $state(0);

	const NAME_MIN_WIDTH = 96;
	const NAME_PADDING = 16;

	$effect(() => {
		if (activeRecording && activeRecording.id !== editingRecordingId) {
			editingRecordingId = activeRecording.id;
			nameDraft = activeRecording.name ?? "";
			isEditingName = false;
		} else if (!activeRecording) {
			editingRecordingId = null;
			isEditingName = false;
			nameDraft = "";
		}
	});

	async function beginEditingName() {
		if (!activeRecording) return;
		nameDraft = activeRecording.name ?? "";
		isEditingName = true;
		await tick();
		nameInputRef?.focus();
	}

	async function saveName() {
		if (!activeRecording) {
			isEditingName = false;
			return;
		}
		const trimmed = nameDraft.trim();
		await onrenamerecording(
			activeRecording.id,
			trimmed === "" ? null : trimmed,
		);
		isEditingName = false;
	}

	function cancelEditing() {
		if (activeRecording) nameDraft = activeRecording.name ?? "";
		isEditingName = false;
	}

	function formatElapsed(ms: number): string {
		const totalSeconds = Math.floor(ms / 1000);
		const hours = Math.floor(totalSeconds / 3600);
		const minutes = Math.floor((totalSeconds % 3600) / 60);
		const seconds = totalSeconds % 60;
		if (hours > 0)
			return `${hours}:${minutes.toString().padStart(2, "0")}:${seconds.toString().padStart(2, "0")}`;
		return `${minutes}:${seconds.toString().padStart(2, "0")}`;
	}
</script>

<header
	class="flex items-center justify-between px-3 py-1.5 border-b border-neutral-800 bg-neutral-900 shrink-0"
>
	<div class="flex items-center gap-2">
		<div class="flex border border-neutral-700">
			<button
				class="px-2 py-0.5 text-[10px] transition-colors {activeTab ===
				'calendar'
					? 'bg-neutral-700'
					: 'hover:bg-neutral-800'}"
				onclick={() => ontabchange("calendar")}
			>
				Calendar
			</button>
			<button
				class="px-2 py-0.5 text-[10px] transition-colors {activeTab === 'tasks'
					? 'bg-neutral-700'
					: 'hover:bg-neutral-800'}"
				onclick={() => ontabchange("tasks")}
			>
				Tasks
			</button>
		</div>

		{#if activeTab === "calendar"}
			<button
				class="p-1 hover:bg-neutral-800 transition-colors"
				onclick={() => onnavigate(-1)}
			>
				<ChevronLeft size={16} />
			</button>
			<button
				class="px-2 py-0.5 text-xs hover:bg-neutral-800 transition-colors"
				onclick={ongotoday}
			>
				{formatDayHeader(viewAnchor)}
			</button>
			<button
				class="p-1 hover:bg-neutral-800 transition-colors"
				onclick={() => onnavigate(1)}
			>
				<ChevronRight size={16} />
			</button>
			<div class="flex border border-neutral-700 ml-1">
				{#each ["day", "week", "tenday"] as mode}
					<button
						class="px-2 py-0.5 text-[10px] transition-colors {viewMode === mode
							? 'bg-neutral-700'
							: 'hover:bg-neutral-800'}"
						onclick={() => onviewmodechange(mode as ViewMode)}
					>
						{mode === "tenday"
							? "10D"
							: mode.charAt(0).toUpperCase() + mode.slice(1)}
					</button>
				{/each}
			</div>
		{/if}
	</div>

	<div class="flex items-center gap-2">
		<div class="flex-1 flex justify-center px-3 min-w-0">
			{#if activeRecording}
				{@const color = getTaskColor(activeRecording.taskId)}
				<div class="flex flex-col min-w-0">
					{#if isEditingName}
						{@const displayText = nameDraft || "Untitled recording"}
						<!-- Hidden span to measure text width for dynamic input sizing -->
						<span
							class="absolute pointer-events-none select-none opacity-0 whitespace-pre text-sm font-semibold px-2 py-1"
							bind:clientWidth={nameWidth}
						>
							{displayText}
						</span>
						<input
							bind:this={nameInputRef}
							bind:value={nameDraft}
							class="bg-neutral-800 border border-neutral-700 p-0 text-sm text-neutral-100 rounded focus:border-neutral-500 outline-none"
							placeholder="Untitled recording"
							style={`width:${Math.max(
								NAME_MIN_WIDTH,
								nameWidth + NAME_PADDING,
							)}px`}
							onkeydown={(e) => {
								if (e.key === "Enter") saveName();
								if (e.key === "Escape") cancelEditing();
							}}
							onblur={() => isEditingName && saveName()}
						/>
					{:else}
						<button
							class="text-sm font-semibold text-white truncate text-left"
							title="Click to rename recording"
							onclick={beginEditingName}
						>
							{activeRecording.name?.trim() || "Untitled recording"}
						</button>
					{/if}
					<div
						class="text-[11px] leading-none truncate"
						style={`color:${color};`}
					>
						{activeRecordingTask?.title ?? "No task selected"}
					</div>
				</div>
			{:else if lastRecording}
				{@const color = getTaskColor(recordingContextTask?.id ?? null)}
				<div class="flex flex-col min-w-0">
					<span
						class="text-sm font-semibold truncate"
						style={`color:${color};`}
					>
						{recordingContextTask?.title ?? "No task selected"}
					</span>
					{#if lastRecording.name}
						<span class="text-[11px] text-neutral-200 truncate">
							{lastRecording.name}
						</span>
					{/if}
				</div>
			{:else}
				{@const color = getTaskColor(recordingContextTask?.id ?? null)}
				<div class="flex flex-col min-w-0">
					<span
						class="text-sm font-semibold truncate"
						style={`color:${color};`}
					>
						{recordingContextTask?.title ?? "No task selected"}
					</span>
					<span class="text-xs text-neutral-500">No recent recording</span>
				</div>
			{/if}
		</div>

		<div class="flex items-center gap-1">
			{#if activeRecording}
				<span class="text-xs font-mono text-red-400 mr-1"
					>{formatElapsed(elapsedTime)}</span
				>
				{#if activeRecording.taskId}
					<button
						class="p-1.5 bg-green-700 hover:bg-green-600 transition-colors"
						onclick={onfinishclick}
						title="Finish task"
					>
						<Check size={14} />
					</button>
				{/if}
				<button
					class="p-1.5 bg-red-600 hover:bg-red-700 transition-colors"
					onclick={onplayclick}
					title="Stop recording"
				>
					<Square size={14} />
				</button>
			{:else}
				<button
					class="p-1.5 transition-colors {canStartTaskRecording
						? 'bg-neutral-700 hover:bg-neutral-600'
						: 'bg-neutral-800 text-neutral-600 cursor-not-allowed'}"
					onclick={onplayclick}
					disabled={!canStartTaskRecording}
					title={canStartTaskRecording
						? "Start recording (task)"
						: "Select a task to record"}
				>
					<Play size={14} />
				</button>
				<button
					class="p-1.5 bg-neutral-800 hover:bg-neutral-700 transition-colors"
					onclick={onstartunassignedclick}
					title="Start unassigned recording"
				>
					<Circle size={14} />
				</button>
			{/if}
		</div>
	</div>
</header>
