<script lang="ts">
	import type {
		EfficiencyBlockRecord,
		Task,
		TimeBlockRecord,
	} from "$lib/types";
	import {
		msToPixels,
		formatTime,
		clampToScheduleRange,
	} from "$lib/utils/scheduleConfig";
	import { getTaskColor, hexToRgba } from "$lib/utils/colors";

	type Props = {
		block: EfficiencyBlockRecord;
		position: { day: string; startAt: number; endAt: number } | null;
		simulatedNow: number;
		nowMs: number;
		timeBlocks: TimeBlockRecord[];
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
		simulatedNow,
		nowMs,
		timeBlocks,
		task,
		selected,
		previewing,
		onclick,
		onmousedown,
		onresizestart,
	}: Props = $props();

	function overlapMs(
		aStart: number,
		aEnd: number,
		bStart: number,
		bEnd: number,
	) {
		const start = Math.max(aStart, bStart);
		const end = Math.min(aEnd, bEnd);
		return Math.max(0, end - start);
	}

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

	const elapsedEnd = $derived(
		Math.min(Math.max(simulatedNow, outerStartAt), outerEndAt),
	);
	const elapsedMs = $derived(Math.max(0, elapsedEnd - outerStartAt));
	const totalMs = $derived(Math.max(0, outerEndAt - outerStartAt));
	const remainingMs = $derived(
		Math.max(0, outerEndAt - Math.max(simulatedNow, outerStartAt)),
	);

	const recordedElapsedMs = $derived.by(() => {
		let total = 0;
		for (const b of timeBlocks) {
			if (block.taskId && b.taskId !== block.taskId) continue;
			// Ongoing recordings should use real time, not simulated view time.
			const bEnd = b.endAt ?? nowMs;
			total += overlapMs(b.startAt, bEnd, outerStartAt, elapsedEnd);
		}
		return total;
	});

	const liveEfficiencyPct = $derived.by(() => {
		if (elapsedMs <= 0) return 0;
		return (recordedElapsedMs / elapsedMs) * 100;
	});

	const requiredRemainingPct = $derived.by(() => {
		if (totalMs <= 0) return 0;
		const targetMs =
			(totalMs * Math.max(1, Math.min(100, block.targetPercent))) / 100;
		const neededMs = Math.max(0, targetMs - recordedElapsedMs);
		if (remainingMs <= 0) return neededMs > 0 ? 100 : 0;
		return Math.min(100, (neededMs / remainingMs) * 100);
	});

	const remainingColorClass = $derived.by(() => {
		if (requiredRemainingPct <= 50) return "text-green-400";
		if (requiredRemainingPct <= 75) return "text-yellow-400";
		return "text-red-400";
	});

	const color = $derived(block.taskId ? getTaskColor(block.taskId) : "#a3a3a3");
	const startLabel = $derived(formatTime(outerStartAt));
	const endLabel = $derived(formatTime(outerEndAt));
	const labelFitsInside = $derived(height >= 28);
	const displayTitle = $derived.by(() => {
		const taskTitle = task?.title?.trim() ?? "";
		const target = `${Math.max(1, Math.min(100, block.targetPercent))}%`;
		if (taskTitle) return `Efficiency ${target} · ${taskTitle}`;
		return `Efficiency ${target}`;
	});

	function fmtPct(p: number) {
		return `${Math.round(p)}%`;
	}
</script>

<div
	data-block
	role="button"
	tabindex="0"
	class="absolute left-0.5 right-0.5 cursor-pointer border border-dashed transition-shadow"
	style="top: {top}px; height: {Math.max(
		height,
		1,
	)}px; border-color: {color}; background: {hexToRgba(
		color,
		0.08,
	)}; {selected || previewing ? `box-shadow: 0 0 0 1px ${color};` : ''}"
	{onclick}
	{onmousedown}
	onkeydown={(e) => {
		if (e.key === "Enter" || e.key === " ") onclick(e as unknown as MouseEvent);
	}}
>
	{#if labelFitsInside}
		<div class="absolute inset-0 p-1 flex flex-col gap-0.5">
			<div class="flex items-center gap-1 text-[9px] font-semibold min-w-0">
				<span class="text-neutral-100 font-semibold shrink-0">
					{fmtPct(liveEfficiencyPct)}
				</span>
				<span class="text-neutral-400 shrink-0">|</span>
				<span class="{remainingColorClass} font-semibold shrink-0">
					{fmtPct(requiredRemainingPct)}
				</span>
				<span class="text-neutral-400 shrink-0 text-[9px]">of remaining</span>
			</div>
			<div class="text-[9px] truncate" style={`color:${color};`}>
				{displayTitle}
			</div>
			<div class="text-[9px] text-neutral-400 leading-none">
				{startLabel} – {endLabel}
			</div>
		</div>
	{:else}
		<div class="absolute left-0 right-0 top-full pt-0.5 space-y-0.5">
			<div class="flex items-center gap-1 text-[9px] font-semibold min-w-0">
				<span class="text-neutral-100 font-semibold shrink-0">
					{fmtPct(liveEfficiencyPct)}
				</span>
				<span class="text-neutral-400 shrink-0">|</span>
				<span class="{remainingColorClass} font-semibold shrink-0">
					{fmtPct(requiredRemainingPct)}
				</span>
				<span class="text-neutral-400 shrink-0 text-[9px]">of remaining</span>
			</div>
			<div class="text-[9px] truncate" style={`color:${color};`}>
				{displayTitle}
			</div>
			<div class="text-[9px] text-neutral-400 leading-none">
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
