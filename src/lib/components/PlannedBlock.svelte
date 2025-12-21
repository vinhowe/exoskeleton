<script lang="ts">
	import type { PlannedBlockRecord, Task } from "$lib/types";
	import {
		msToPixels,
		formatTime,
		clampToScheduleRange,
	} from "$lib/utils/scheduleConfig";
	import { getTaskColor, hexToRgba } from "$lib/utils/colors";

	type TimeStatus = {
		estimateMinutes: number;
		recordedMinutesBefore: number;
		timeLeftMinutes: number;
	};

	type Props = {
		block: PlannedBlockRecord;
		position: { day: string; startAt: number; endAt: number } | null;
		timeStatus: TimeStatus | null;
		task: Task | null;
		selected: boolean;
		previewing: boolean;
		onclick: (e: MouseEvent) => void;
		onmousedown: (e: MouseEvent) => void;
		onresizestart: (e: MouseEvent, edge: "top" | "bottom") => void;
	};

	let {
		block,
		position,
		timeStatus,
		task,
		selected,
		previewing,
		onclick,
		onmousedown,
		onresizestart,
	}: Props = $props();

	const color = $derived(getTaskColor(block.taskId));
	const day = $derived(position?.day ?? block.day);
	const outerStartAt = $derived(
		clampToScheduleRange(position?.startAt ?? block.startAt, day),
	);
	const outerEndAt = $derived(
		clampToScheduleRange(position?.endAt ?? block.endAt, day),
	);
	const top = $derived(msToPixels(outerStartAt));
	const height = $derived(
		Math.max(msToPixels(outerEndAt) - msToPixels(outerStartAt), 1),
	);
	const innerStartAt = $derived.by(() => {
		if (!timeStatus) return outerStartAt;
		const remainingMs = Math.max(0, timeStatus.timeLeftMinutes * 60_000);
		return Math.max(outerEndAt - remainingMs, outerStartAt);
	});
	const innerOffsetPx = $derived(
		Math.max(0, msToPixels(innerStartAt) - msToPixels(outerStartAt)),
	);
	const innerHeight = $derived.by(() => {
		const desired = msToPixels(outerEndAt) - msToPixels(innerStartAt);
		const available = Math.max(0, height - innerOffsetPx);
		return Math.max(1, Math.min(desired, available));
	});
	const startLabel = $derived(formatTime(outerStartAt));
	const endLabel = $derived(formatTime(outerEndAt));
	const labelFitsInside = $derived(innerHeight >= 24);
	const displayTitle = $derived.by(() => {
		const t = block.title?.trim() ?? "";
		const taskTitle = task?.title?.trim() ?? "";
		if (t && taskTitle) return `${t} · ${taskTitle}`;
		return t || taskTitle || "Planned";
	});
	const timeLeftLabel = $derived.by(() => {
		if (!timeStatus) return "";
		const rounded = Math.max(0, Math.round(timeStatus.timeLeftMinutes));
		const hours = Math.floor(rounded / 60);
		const mins = rounded % 60;
		if (hours > 0) return mins ? `${hours}h${mins}m` : `${hours}h`;
		return `${mins}m`;
	});
</script>

<div
	data-block
	role="button"
	tabindex="0"
	class="absolute left-0.5 right-0.5 cursor-pointer border border-dashed transition-shadow"
	style="top: {top}px; height: {Math.max(
		height,
		1,
	)}px; border-color: {color}; {selected || previewing
		? `box-shadow: 0 0 0 1px ${color};`
		: ''}"
	{onclick}
	{onmousedown}
	onkeydown={(e) => {
		if (e.key === "Enter" || e.key === " ") onclick(e as unknown as MouseEvent);
	}}
>
	<div
		class="absolute left-0 right-0"
		style={`top:${innerOffsetPx}px; height:${innerHeight}px; background:${hexToRgba(
			color,
			0.2,
		)};`}
	></div>
	{#if labelFitsInside}
		<div
			class="absolute inset-0 p-1 flex flex-col gap-0.5"
			style={`padding-top:${Math.max(innerOffsetPx, 0)}px;`}
		>
			<div class="flex items-center gap-1 text-[9px] font-semibold">
				{#if timeLeftLabel}
					<span class="text-neutral-100 font-semibold shrink-0">
						{timeLeftLabel}
					</span>
				{/if}
				<span class="truncate" style={`color:${color};`}>
					{displayTitle}
				</span>
			</div>
			<div class="text-[9px] text-neutral-300 leading-none">
				{startLabel} – {endLabel}
			</div>
		</div>
	{:else}
		<div class="absolute left-0 right-0 top-full pt-0.5 space-y-0.5">
			<div class="flex items-center gap-1 text-[9px] font-semibold">
				{#if timeLeftLabel}
					<span class="text-neutral-100 font-semibold shrink-0">
						{timeLeftLabel}
					</span>
				{/if}
				<span class="truncate" style={`color:${color};`}>
					{displayTitle}
				</span>
			</div>
			<div class="text-[9px] text-neutral-300 leading-none">
				{startLabel} – {endLabel}
			</div>
		</div>
	{/if}
	<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
	<div
		role="separator"
		aria-orientation="horizontal"
		aria-label="Resize top edge"
		class="absolute top-0 left-0 right-0 h-1 cursor-ns-resize"
		onmousedown={(e) => onresizestart(e, "top")}
	></div>
	<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
	<div
		role="separator"
		aria-orientation="horizontal"
		aria-label="Resize bottom edge"
		class="absolute bottom-0 left-0 right-0 h-1 cursor-ns-resize"
		onmousedown={(e) => onresizestart(e, "bottom")}
	></div>
</div>
