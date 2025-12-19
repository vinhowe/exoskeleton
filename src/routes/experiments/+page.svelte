<script lang="ts">
	import { onMount } from "svelte";
	import { dataLayer } from "$lib/dataLayer";
	import type { AppState, Experiment } from "$lib/types";
	import { getNextIterationEndAt } from "$lib/utils/reviewSchedule";
	import Button from "$lib/components/ui/Button.svelte";
	import EditableTextBlock from "$lib/components/ui/EditableTextBlock.svelte";
	import TitleBodyEditor from "$lib/components/TitleBodyEditor.svelte";

	let loading = $state(true);
	let appState = $state<AppState | null>(null);
	let experiments = $state<Experiment[]>([]);
	let newExperimentTitle = $state("");
	let newExperimentBody = $state("");
	let isCreating = $state(false);
	let editingExperimentId = $state<string | null>(null);

	const nextIterationEndAt = $derived.by(() => {
		if (!appState?.nextIterationReviewAt) return null;
		return getNextIterationEndAt({
			iterationEndAt: appState.nextIterationReviewAt,
			iterationLengthWeeks: appState.iterationLengthWeeks,
		});
	});

	async function load() {
		loading = true;
		await dataLayer.init();
		appState = await dataLayer.getAppState();
		experiments = await dataLayer.getExperiments({ status: "active" });
		loading = false;
	}

	async function createExperiment() {
		if (!appState?.nextIterationReviewAt) return;
		await dataLayer.createExperiment({
			title: newExperimentTitle.trim(),
			bodyMdCurrent: newExperimentBody,
			plannedGraduationAt: appState.nextIterationReviewAt,
		});
		newExperimentTitle = "";
		newExperimentBody = "";
		isCreating = false;
		await load();
	}

	async function saveExperiment(experimentId: string, next: string) {
		await dataLayer.saveExperimentBody({
			experimentId,
			bodyMdCurrent: next,
			source: "manual",
		});
		await load();
	}

	async function saveExperimentTitle(experimentId: string, next: string) {
		await dataLayer.updateExperimentTitle(experimentId, next.trim());
		await load();
	}

	async function saveExperimentAll(
		experimentId: string,
		next: { title: string; body: string },
	) {
		await dataLayer.updateExperimentTitle(experimentId, next.title.trim());
		await dataLayer.saveExperimentBody({
			experimentId,
			bodyMdCurrent: next.body,
			source: "manual",
		});
		editingExperimentId = null;
		await load();
	}

	onMount(load);
</script>

<div class="mx-auto max-w-4xl px-4 py-6 space-y-4">
	<div class="space-y-1">
		<h1 class="text-xl font-semibold text-zinc-100">Experiments</h1>
		<p class="text-sm text-zinc-400">
			Active experiments. Edits create full-text revisions on blur.
		</p>
	</div>

	{#if appState?.nextIterationReviewAt}
		<div class="border border-zinc-800 bg-zinc-950 p-4 text-sm text-zinc-300">
			<div>
				Current iteration ends:
				<span class="text-zinc-100"
					>{new Date(appState.nextIterationReviewAt).toLocaleString()}</span
				>
			</div>
			{#if nextIterationEndAt !== null}
				<div class="text-xs text-zinc-500">
					Next iteration ends: {new Date(nextIterationEndAt).toLocaleString()}
				</div>
			{/if}
		</div>
	{/if}

	<div class="border border-zinc-800 bg-zinc-950 p-4 space-y-3">
		<div class="flex items-center justify-between gap-2">
			<h2 class="text-sm font-semibold text-zinc-100">New experiment</h2>
			{#if !isCreating}
				<Button
					variant="primary"
					onclick={() => {
						newExperimentTitle = "";
						newExperimentBody = "";
						isCreating = true;
					}}>Create</Button
				>
			{/if}
		</div>

		{#if isCreating}
			<TitleBodyEditor
				mode="create"
				title={newExperimentTitle}
				body={newExperimentBody}
				titleLabel="Title (required)"
				bodyLabel="Body (optional)"
				titlePlaceholder="What’s the experiment?"
				bodyPlaceholder="Spec / notes…"
				primaryLabel="Create"
				onSave={async ({ title, body }) => {
					newExperimentTitle = title;
					newExperimentBody = body;
					await createExperiment();
				}}
				onCancel={() => {
					newExperimentTitle = "";
					newExperimentBody = "";
					isCreating = false;
				}}
			/>
		{/if}
	</div>

	{#if loading}
		<div class="text-sm text-zinc-400">Loading…</div>
	{:else if experiments.length === 0}
		<div class="border border-zinc-800 bg-zinc-950 p-4 text-sm text-zinc-400">
			No active experiments.
		</div>
	{:else}
		<div class="space-y-3">
			{#each experiments as e (e.id)}
				<div class="border border-zinc-800 bg-zinc-950 p-4 space-y-2">
					<div class="flex flex-wrap items-center justify-between gap-2">
						<div class="text-xs text-zinc-500">
							Created {new Date(e.createdAt).toLocaleString()} • due{" "}
							{new Date(e.plannedGraduationAt).toLocaleString()}
						</div>
						<div class="flex items-center gap-2">
							<a
								class="text-xs text-zinc-400 hover:text-zinc-200"
								href="/iteration-review">Iteration review →</a
							>
							{#if editingExperimentId !== e.id}
								<Button
									size="sm"
									variant="secondary"
									onclick={() => (editingExperimentId = e.id)}>Edit</Button
								>
							{/if}
						</div>
					</div>

					{#if editingExperimentId === e.id}
						<TitleBodyEditor
							mode="edit"
							title={e.title}
							body={e.bodyMdCurrent}
							titleLabel="Title (required)"
							bodyLabel="Body (optional)"
							onSave={async (next) => saveExperimentAll(e.id, next)}
							onCancel={() => (editingExperimentId = null)}
						/>
					{:else}
						<div class="text-sm font-semibold text-zinc-100">
							{e.title || "(untitled)"}
						</div>
						{#if e.bodyMdCurrent.trim().length}
							<pre class="whitespace-pre-wrap text-sm text-zinc-100">
{e.bodyMdCurrent}</pre>
						{:else}
							<div class="text-sm text-zinc-500">(no body)</div>
						{/if}
					{/if}
				</div>
			{/each}
		</div>
	{/if}
</div>
