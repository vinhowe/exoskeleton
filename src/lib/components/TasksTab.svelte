<script lang="ts">
	import { tick } from "svelte";
	import type { Task } from "$lib/types";
	import { getTaskColor } from "$lib/utils/colors";
	import { formatDayHeader } from "$lib/utils/dateFormat";
	import { Check, Trash2, Undo2 } from "@lucide/svelte";

	type SelectableItem =
		| { type: "planned"; id: string }
		| { type: "efficiency"; id: string }
		| { type: "recorded"; id: string }
		| { type: "task"; id: string };

	type Props = {
		tasks: Task[];
		loading: boolean;
		selection: SelectableItem[];
		onselect: (item: SelectableItem, e: MouseEvent) => void;
		oncreatetask: (title: string) => Promise<string | void>;
		onreorderinbox: (orderedTaskIds: string[]) => Promise<void>;
		onfinishtask: (id: string) => Promise<void>;
		onundotask: (id: string) => Promise<void>;
		ondeletetask: (id: string) => Promise<void>;
	};

	let {
		tasks,
		loading,
		selection,
		onselect,
		oncreatetask,
		onreorderinbox,
		onfinishtask,
		onundotask,
		ondeletetask,
	}: Props = $props();

	let creating = $state(false);
	let newTitle = $state("");
	let inputRef = $state<HTMLInputElement | undefined>();

	const inboxTasks = $derived.by(() => {
		// Inbox = undated + untimed tasks. Order is inbox-specific (inboxOrder).
		const inbox = tasks.filter((t) => t.dueDay === null && t.dueTime === null);
		return inbox.toSorted((a, b) => {
			const ao = a.inboxOrder ?? Number.MAX_SAFE_INTEGER;
			const bo = b.inboxOrder ?? Number.MAX_SAFE_INTEGER;
			if (ao !== bo) return ao - bo;
			return a.createdAt - b.createdAt;
		});
	});

	const inboxActive = $derived(inboxTasks.filter((t) => !t.finishedAt));
	const inboxDone = $derived(inboxTasks.filter((t) => t.finishedAt));

	let draggingId = $state<string | null>(null);
	let dragOverId = $state<string | null>(null);
	const selectedTaskId = $derived.by(() => {
		if (selection.length !== 1) return null;
		const item = selection[0];
		return item.type === "task" ? item.id : null;
	});
	const canDeleteSelected = $derived(selectedTaskId !== null);

	function reorderIds(ids: string[], fromId: string, toId: string) {
		const fromIndex = ids.indexOf(fromId);
		const toIndex = ids.indexOf(toId);
		if (fromIndex === -1 || toIndex === -1) return ids;
		if (fromIndex === toIndex) return ids;
		const next = [...ids];
		const [moved] = next.splice(fromIndex, 1);
		next.splice(toIndex, 0, moved);
		return next;
	}

	async function commitReorder(fromId: string, toId: string) {
		const ids = inboxActive.map((t) => t.id);
		const nextIds = reorderIds(ids, fromId, toId);
		if (nextIds === ids) return;
		await onreorderinbox(nextIds);
	}

	function isSelectedTask(taskId: string) {
		return selection.some((s) => s.type === "task" && s.id === taskId);
	}

	function formatWhen(task: Task) {
		if (task.dueTime !== null) {
			const d = new Date(task.dueTime);
			return d.toLocaleString("en-US", {
				month: "short",
				day: "numeric",
				hour: "numeric",
				minute: "2-digit",
			});
		}
		if (task.dueDay) {
			return formatDayHeader(task.dueDay);
		}
		return "No date";
	}

	async function startCreate() {
		creating = true;
		newTitle = "";
		await tick();
		inputRef?.focus();
	}

	async function confirmCreate() {
		const title = newTitle.trim();
		creating = false;
		newTitle = "";
		if (title) await oncreatetask(title);
	}

	function cancelCreate() {
		creating = false;
		newTitle = "";
	}
</script>

<div class="flex-1 overflow-y-auto bg-neutral-950">
	<div
		class="border-b border-neutral-800 bg-neutral-900 px-2 py-1 flex items-center gap-2 shrink-0"
	>
		<h1 class="text-sm font-semibold text-neutral-100 min-w-0">Tasks</h1>

		<div class="flex-1"></div>

		<button
			class="h-7 w-7 inline-flex items-center justify-center transition-colors {canDeleteSelected
				? 'text-neutral-400 hover:text-white hover:bg-neutral-800'
				: 'text-neutral-700 cursor-not-allowed'}"
			title={canDeleteSelected
				? "Delete selected task"
				: "Select a single task to delete"}
			disabled={!canDeleteSelected}
			onclick={() => selectedTaskId && ondeletetask(selectedTaskId)}
		>
			<Trash2 size={14} />
		</button>

		{#if creating}
			<div class="flex items-center gap-1">
				<input
					bind:this={inputRef}
					bind:value={newTitle}
					class="h-7 w-72 max-w-[55vw] px-2 text-[12px] bg-neutral-800 border border-neutral-700 text-neutral-200 outline-none focus:border-neutral-500"
					placeholder="New task…"
					onkeydown={(e) => {
						if (e.key === "Enter") confirmCreate();
						if (e.key === "Escape") cancelCreate();
					}}
				/>
				<button
					class="h-7 px-2 text-[12px] bg-neutral-800 border border-neutral-700 hover:border-neutral-500"
					onclick={confirmCreate}
				>
					Add
				</button>
			</div>
		{:else}
			<button
				class="h-7 px-2 text-[12px] bg-neutral-800 border border-neutral-700 hover:border-neutral-500"
				onclick={startCreate}
			>
				+ New task
			</button>
		{/if}
	</div>

	{#if loading}
		<p class="p-3 text-[12px] text-neutral-500">Loading…</p>
	{:else}
		<div class="p-3 space-y-4">
			<section class="space-y-2">
				<div class="flex items-baseline justify-between">
					<h2 class="text-[11px] font-semibold text-neutral-300">Inbox</h2>
					<span class="text-[10px] text-neutral-500">
						{inboxActive.length} active · {inboxDone.length} done
					</span>
				</div>

				{#if inboxActive.length === 0 && inboxDone.length === 0}
					<p class="text-[12px] text-neutral-600">Nothing here.</p>
				{/if}

				<div class="space-y-px">
					{#each inboxActive as task (task.id)}
						{@const color = getTaskColor(task.id)}
						{@const selected = isSelectedTask(task.id)}
						<div
							role="button"
							tabindex="0"
							draggable="true"
							class="flex items-center gap-2 px-2 py-1 cursor-grab hover:bg-neutral-900 {selected
								? 'bg-neutral-900 ring-1 ring-neutral-700'
								: ''} {dragOverId === task.id && draggingId !== task.id
								? 'ring-1 ring-blue-500'
								: ''}"
							onclick={(e) => onselect({ type: "task", id: task.id }, e)}
							onkeydown={(e) => {
								if (e.key === "Enter" || e.key === " ")
									onselect(
										{ type: "task", id: task.id },
										e as unknown as MouseEvent,
									);
							}}
							ondragstart={() => {
								draggingId = task.id;
							}}
							ondragover={(e) => {
								e.preventDefault();
								if (draggingId && draggingId !== task.id) dragOverId = task.id;
							}}
							ondrop={async (e) => {
								e.preventDefault();
								if (!draggingId) return;
								const from = draggingId;
								const to = task.id;
								draggingId = null;
								dragOverId = null;
								await commitReorder(from, to);
							}}
							ondragend={() => {
								draggingId = null;
								dragOverId = null;
							}}
						>
							<div
								class="w-2 h-2 shrink-0"
								style={`background:${color};`}
							></div>
							<div class="min-w-0 flex-1">
								<div class="text-[12px] text-neutral-100 truncate">
									{task.title}
								</div>
								<div class="text-[10px] text-neutral-500 truncate">Inbox</div>
							</div>
							<button
								class="p-1 hover:bg-neutral-800 transition-colors shrink-0"
								title="Finish"
								onclick={(e) => {
									e.stopPropagation();
									onfinishtask(task.id);
								}}
							>
								<Check size={14} />
							</button>
						</div>
					{/each}

					{#each inboxDone as task (task.id)}
						{@const color = getTaskColor(task.id)}
						{@const selected = isSelectedTask(task.id)}
						<div
							role="button"
							tabindex="0"
							class="flex items-center gap-2 px-2 py-1 cursor-pointer bg-neutral-950/30 hover:bg-neutral-900 {selected
								? 'ring-1 ring-neutral-700'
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
								class="w-2 h-2 shrink-0 opacity-50"
								style={`background:${color};`}
							></div>
							<div class="min-w-0 flex-1">
								<div class="text-[12px] text-neutral-500 truncate line-through">
									{task.title}
								</div>
								<div class="text-[10px] text-neutral-600 truncate">Inbox</div>
							</div>
							<button
								class="p-1 hover:bg-neutral-800 transition-colors shrink-0"
								title="Undo"
								onclick={(e) => {
									e.stopPropagation();
									onundotask(task.id);
								}}
							>
								<Undo2 size={14} />
							</button>
						</div>
					{/each}
				</div>
			</section>
		</div>
	{/if}
</div>
