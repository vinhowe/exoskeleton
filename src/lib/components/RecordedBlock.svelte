<script lang="ts">
	import type { TimeBlockRecord, Task } from "$lib/types";
	import { msToPixels } from "$lib/utils/scheduleConfig";
	import { getTaskColor, hexToRgba } from "$lib/utils/colors";

	type Props = {
		block: TimeBlockRecord;
		position: { day: string; startAt: number; endAt: number } | null;
		simulatedNow: number;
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
		task,
		selected,
		previewing,
		onclick,
		onmousedown,
		onresizestart,
	}: Props = $props();

	const color = $derived(getTaskColor(block.taskId));
	const isActive = $derived(block.endAt === null);
	const endAt = $derived(position?.endAt ?? block.endAt ?? simulatedNow);
	const top = $derived(
		position ? msToPixels(position.startAt) : msToPixels(block.startAt),
	);
	const height = $derived(msToPixels(endAt) - top);
</script>

<div
	data-block
	role="button"
	tabindex="0"
	class="absolute left-0.5 right-0.5 cursor-pointer transition-shadow {isActive
		? 'animate-pulse'
		: ''}"
	style="top: {top}px; height: {Math.max(height, 1)}px; background: {hexToRgba(
		color,
		0.35,
	)}; {selected || previewing ? `box-shadow: 0 0 0 1px ${color};` : ''}"
	{onclick}
	{onmousedown}
	onkeydown={(e) => {
		if (e.key === "Enter" || e.key === " ") onclick(e as unknown as MouseEvent);
	}}
>
	<div class="absolute inset-0 p-0.5 overflow-hidden">
		<span class="text-[9px] font-medium truncate block" style="color: {color}">
			{block.name ?? task?.title ?? ""}
		</span>
	</div>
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
