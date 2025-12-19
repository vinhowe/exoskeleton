<script lang="ts">
	import { onMount } from "svelte";
	import { dataLayer } from "$lib/dataLayer";
	import type { Issue } from "$lib/types";
	import Button from "$lib/components/ui/Button.svelte";
	import IssueEditor from "$lib/components/IssueEditor.svelte";

	let loading = $state(true);
	let includeClosed = $state(false);
	let issues = $state<Issue[]>([]);

	let draggingId = $state<string | null>(null);
	let isCreating = $state(false);
	let createTitle = $state("");
	let createDescription = $state("");

	async function load() {
		loading = true;
		await dataLayer.init();
		issues = await dataLayer.getIssues({ includeClosed });
		loading = false;
	}

	function reorderInMemory(fromId: string, toId: string) {
		const fromIdx = issues.findIndex((i) => i.id === fromId);
		const toIdx = issues.findIndex((i) => i.id === toId);
		if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) return;
		const next = issues.slice();
		const [moved] = next.splice(fromIdx, 1);
		next.splice(toIdx, 0, moved);
		issues = next;
	}

	async function persistOrder() {
		await dataLayer.reorderIssues(
			issues.map((i, idx) => ({ id: i.id, sortOrder: idx + 1 })),
		);
		await load();
	}

	function openCreate() {
		createTitle = "";
		createDescription = "";
		isCreating = true;
	}

	function cancelCreate() {
		createTitle = "";
		createDescription = "";
		isCreating = false;
	}

	async function createIssue() {
		const created = await dataLayer.createIssue({
			name: createTitle.trim(),
			bodyMd: createDescription,
		});
		isCreating = false;
		window.location.href = `/issues/${created.id}`;
	}

	async function toggleClosed() {
		includeClosed = !includeClosed;
		await load();
	}

	async function closeIssue(id: string) {
		await dataLayer.closeIssue(id);
		await load();
	}

	async function reopenIssue(id: string) {
		await dataLayer.reopenIssue(id);
		await load();
	}

	async function deleteIssue(id: string) {
		if (!confirm("Delete this issue?")) return;
		await dataLayer.deleteIssue(id);
		await load();
	}

	onMount(load);
</script>

<div class="mx-auto max-w-4xl px-4 py-6 space-y-4">
	<div class="flex items-center justify-between gap-3">
		<div class="space-y-1">
			<h1 class="text-xl font-semibold text-zinc-100">Issues</h1>
			<p class="text-sm text-zinc-400">
				Personal issues with comments and manual ordering.
			</p>
		</div>
		<div class="flex items-center gap-2">
			<Button variant="secondary" onclick={toggleClosed}>
				{includeClosed ? "Hide closed" : "Show closed"}
			</Button>
			<Button variant="primary" onclick={openCreate}>New issue</Button>
		</div>
	</div>

	{#if isCreating}
		<div class="border border-zinc-800 bg-zinc-950 p-4 space-y-3">
			<h2 class="text-sm font-semibold text-zinc-100">Create issue</h2>
			<IssueEditor
				mode="create"
				title={createTitle}
				description={createDescription}
				onSave={async ({ title, description }) => {
					createTitle = title;
					createDescription = description;
					await createIssue();
				}}
				onCancel={cancelCreate}
			/>
		</div>
	{/if}

	{#if loading}
		<div class="text-sm text-zinc-400">Loading…</div>
	{:else if issues.length === 0}
		<div class="border border-zinc-800 bg-zinc-950 p-4 text-sm text-zinc-400">
			No issues yet.
		</div>
	{:else}
		<div class="border border-zinc-800 bg-zinc-950 overflow-hidden">
			{#each issues as i (i.id)}
				<div
					class="flex items-center justify-between gap-3 border-b border-zinc-900 px-4 py-3 last:border-b-0"
					role="listitem"
					aria-label="Issue"
					draggable="true"
					ondragstart={() => (draggingId = i.id)}
					ondragover={(e) => {
						e.preventDefault();
						if (draggingId) reorderInMemory(draggingId, i.id);
					}}
					ondrop={async () => {
						draggingId = null;
						await persistOrder();
					}}
					ondragend={() => (draggingId = null)}
				>
					<a class="min-w-0 flex-1" href={`/issues/${i.id}`}>
						<div class="truncate text-sm font-medium text-zinc-100">
							{i.name || "(untitled)"}
						</div>
						<div class="text-xs text-zinc-500">
							{i.status} • created {new Date(i.createdAt).toLocaleString()}
						</div>
					</a>
					<div class="flex items-center gap-2">
						{#if i.status === "open"}
							<Button
								size="sm"
								variant="secondary"
								onclick={() => closeIssue(i.id)}>Close</Button
							>
						{:else}
							<Button
								size="sm"
								variant="secondary"
								onclick={() => reopenIssue(i.id)}>Reopen</Button
							>
						{/if}
						<Button
							size="sm"
							variant="secondary"
							onclick={() => deleteIssue(i.id)}>Delete</Button
						>
					</div>
				</div>
			{/each}
		</div>
		<div class="text-xs text-zinc-500">
			Drag and drop to reorder. Order is saved on drop.
		</div>
	{/if}
</div>
