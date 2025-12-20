<script lang="ts">
	import type { Task } from "$lib/types";
	import {
		msToPixels,
		formatTime,
		clampToScheduleRange,
	} from "$lib/utils/scheduleConfig";
	import { getTaskColor, hexToRgba } from "$lib/utils/colors";
	import { formatDayHeader } from "$lib/utils/dateFormat";
	import { Check, Play, Undo2 } from "@lucide/svelte";

	type Props = {
		task: Task | null;
		block: { id: string; startAt: number; endAt: number; fixed: boolean };
		timeStatus?: {
			estimateMinutes: number;
			recordedMinutesBefore: number;
			timeLeftMinutes: number;
		} | null;
		position: { day: string; startAt: number; endAt: number } | null;
		selected: boolean;
		previewing: boolean;
		topResizable?: boolean;
		bottomResizable?: boolean;
		onclick: (e: MouseEvent) => void;
		onmousedown: (e: MouseEvent) => void;
		onresizestart: (e: MouseEvent, edge: "top" | "bottom") => void;
		oncomplete?: () => void;
		onundo?: () => void;
		onplay?: () => void;
	};

	let {
		task,
		block,
		timeStatus,
		position,
		selected,
		previewing,
		topResizable = true,
		bottomResizable = true,
		onclick,
		onmousedown,
		onresizestart,
		oncomplete,
		onundo,
		onplay,
	}: Props = $props();

	const color = $derived(getTaskColor(task?.id ?? block.id));
	const day = $derived(position?.day ?? task?.dueDay ?? "");
	const outerEndAt = $derived(
		day
			? clampToScheduleRange(position?.endAt ?? block.endAt, day)
			: (position?.endAt ?? block.endAt),
	);
	const outerStartAt = $derived(
		day
			? clampToScheduleRange(position?.startAt ?? block.startAt, day)
			: (position?.startAt ?? block.startAt),
	);
	const top = $derived(msToPixels(outerStartAt));
	const height = $derived(
		Math.max(msToPixels(outerEndAt) - msToPixels(outerStartAt), 6),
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
	const isFinished = $derived(Boolean(task?.finishedAt));
	const labelFitsInside = $derived(innerHeight >= 30);
	const showStartTime = $derived(Boolean(block.fixed));
	const timeLeftLabel = $derived.by(() => {
		if (!timeStatus) return "";
		const rounded = Math.max(0, Math.round(timeStatus.timeLeftMinutes));
		const hours = Math.floor(rounded / 60);
		const mins = rounded % 60;
		if (hours > 0) return mins ? `${hours}h${mins}m` : `${hours}h`;
		return `${mins}m`;
	});
</script>

{#snippet TaskLabels(withButtons: boolean)}
	<div class="space-y-0.5">
		<div class="flex items-center gap-1 text-[9px] font-semibold">
			{#if timeLeftLabel}
				<span class="text-neutral-100 font-semibold shrink-0">
					{timeLeftLabel}
				</span>
			{/if}
			<span class="truncate" style={`color:${color};`}>
				{task?.title ?? "Task"}
			</span>
			{#if isFinished}
				{#if withButtons}
					<button
						class="ml-auto p-0.5 rounded hover:bg-neutral-700"
						onclick={(e) => {
							e.stopPropagation();
							onundo?.();
						}}
						title="Undo completion"
					>
						<Undo2 size={10} />
					</button>
				{:else}
					<Undo2 size={10} />
				{/if}
			{:else if withButtons}
				<div class="ml-auto flex items-center gap-0.5">
					<button
						class="p-0.5 rounded hover:bg-neutral-700"
						onclick={(e) => {
							e.stopPropagation();
							onplay?.();
						}}
						title="Start recording"
					>
						<Play size={10} />
					</button>
					<button
						class="p-0.5 rounded hover:bg-neutral-700"
						onclick={(e) => {
							e.stopPropagation();
							oncomplete?.();
						}}
						title="Mark complete"
					>
						<Check size={10} />
					</button>
				</div>
			{:else}
				<div class="flex items-center gap-0.5 ml-auto">
					<button
						class="p-0.5 rounded hover:bg-neutral-700"
						onclick={(e) => {
							e.stopPropagation();
							onplay?.();
						}}
						title="Start recording"
					>
						<Play size={10} />
					</button>
					<Check size={10} />
				</div>
			{/if}
		</div>
		<div class="text-[9px] text-neutral-300 leading-none">
			{#if showStartTime}
				{startLabel} – {endLabel}
			{:else}
				{endLabel}
			{/if}
		</div>
	</div>
{/snippet}

<div
	data-block
	role="button"
	tabindex="0"
	class="absolute left-0.5 right-0.5 cursor-pointer transition-shadow border border-neutral-700/60"
	style="top: {top}px; height: {Math.max(
		height,
		6,
	)}px; background: transparent; border-color: {color}; {selected || previewing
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
	>
		<!-- keep text layering aligned with inner block -->
	</div>
	{#if labelFitsInside}
		<div
			class="absolute inset-0 p-1 flex flex-col gap-0.5"
			style={`padding-top:${Math.max(innerOffsetPx, 0)}px;`}
		>
			{@render TaskLabels(true)}
		</div>
	{:else}
		<div class="absolute left-0 right-0 top-full pt-0.5 space-y-0.5">
			{@render TaskLabels(false)}
		</div>
	{/if}
	<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
	{#if topResizable}
		<div
			role="separator"
			aria-orientation="horizontal"
			aria-label="Resize top edge"
			class="absolute top-0 left-0 right-0 h-1 cursor-ns-resize"
			onmousedown={(e) => onresizestart(e, "top")}
		></div>
	{/if}
	<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
	{#if bottomResizable}
		<div
			role="separator"
			aria-orientation="horizontal"
			aria-label="Resize bottom edge"
			class="absolute bottom-0 left-0 right-0 h-1 cursor-ns-resize"
			onmousedown={(e) => onresizestart(e, "bottom")}
		></div>
	{/if}
</div>
