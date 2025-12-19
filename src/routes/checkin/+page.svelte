<script lang="ts">
	import { onMount } from "svelte";
	import { dataLayer } from "$lib/dataLayer";
	import type { AppState, DailyCheckin, Experiment } from "$lib/types";
	import { getTodayDayString } from "$lib/utils/reviewSchedule";
	import { reviewStore } from "$lib/stores/reviewStore.svelte";
	import Button from "$lib/components/ui/Button.svelte";
	import EditableTextBlock from "$lib/components/ui/EditableTextBlock.svelte";
	import TitleBodyEditor from "$lib/components/TitleBodyEditor.svelte";

	let loading = $state(true);
	let appState = $state<AppState | null>(null);
	let day = $state(getTodayDayString());
	let checkin = $state<DailyCheckin | null>(null);
	let experiments = $state<Experiment[]>([]);
	let isEditingReflection = $state(false);
	let editingExperimentId = $state<string | null>(null);

	async function load() {
		loading = true;
		await dataLayer.init();
		appState = await dataLayer.getAppState();
		day = getTodayDayString();
		checkin = await dataLayer.getOrCreateDailyCheckin(day);
		experiments = await dataLayer.getExperiments({ status: "active" });
		loading = false;
	}

	async function saveReflection(next: string) {
		if (!checkin) return;
		await dataLayer.updateDailyCheckin(checkin.day, { reflectionMd: next });
		await reviewStore.loadData();
		await load();
	}

	async function saveExperiment(experimentId: string, next: string) {
		await dataLayer.saveExperimentBody({
			experimentId,
			bodyMdCurrent: next,
			source: "checkin",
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
			source: "checkin",
		});
		editingExperimentId = null;
		await load();
	}

	async function complete() {
		if (!checkin) return;
		await dataLayer.completeDailyCheckin(checkin.day);
		await reviewStore.loadData();
		await load();
	}

	onMount(load);
</script>

<div class="mx-auto max-w-4xl px-4 py-6 space-y-4">
	<div class="space-y-1">
		<h1 class="text-xl font-semibold text-zinc-100">Daily check-in</h1>
		<p class="text-sm text-zinc-400">
			Reflect on yesterday and refine your active experiments.
		</p>
	</div>

	{#if loading}
		<div class="text-sm text-zinc-400">Loading…</div>
	{:else if !checkin}
		<div class="border border-zinc-800 bg-zinc-950 p-4 text-sm text-zinc-400">
			Couldn’t load today’s check-in.
		</div>
	{:else}
		<div class="border border-zinc-800 bg-zinc-950 p-4 space-y-3">
			<div class="flex flex-wrap items-center justify-between gap-3">
				<div class="text-sm text-zinc-200">
					Day: <span class="font-mono text-zinc-100">{checkin.day}</span>
				</div>
				<div class="flex items-center gap-2">
					{#if checkin.completedAt !== null}
						<div class="text-xs text-emerald-400">
							Completed {new Date(checkin.completedAt).toLocaleString()}
						</div>
					{:else}
						<Button variant="primary" onclick={complete}
							>Complete check-in</Button
						>
					{/if}
				</div>
			</div>
			<div class="space-y-2">
				<div class="flex items-center justify-between gap-2">
					<div class="text-xs text-zinc-500">Reflection</div>
					{#if !isEditingReflection}
						<Button
							size="sm"
							variant="secondary"
							onclick={() => (isEditingReflection = true)}>Edit</Button
						>
					{/if}
				</div>

				{#if isEditingReflection}
					<EditableTextBlock
						value={checkin.reflectionMd}
						placeholder="What happened yesterday? What did you learn? What will you adjust today?"
						onSave={async (next) => {
							await saveReflection(next);
							isEditingReflection = false;
						}}
						onCancel={() => (isEditingReflection = false)}
					/>
				{:else}
					<div class="border border-zinc-800 bg-zinc-950 p-3">
						{#if checkin.reflectionMd.trim().length}
							<pre class="whitespace-pre-wrap text-sm text-zinc-100">
{checkin.reflectionMd}</pre>
						{:else}
							<div class="text-sm text-zinc-500">(no reflection yet)</div>
						{/if}
					</div>
				{/if}
			</div>
		</div>

		<div class="border border-zinc-800 bg-zinc-950 p-4 space-y-3">
			<div class="flex items-center justify-between">
				<h2 class="text-sm font-semibold text-zinc-100">Active experiments</h2>
				<a class="text-xs text-zinc-400 hover:text-zinc-200" href="/experiments"
					>All experiments →</a
				>
			</div>

			{#if experiments.length === 0}
				<div class="text-sm text-zinc-400">No active experiments.</div>
			{:else}
				<div class="space-y-3">
					{#each experiments as e (e.id)}
						<div class="border border-zinc-800 bg-zinc-900 p-3 space-y-2">
							<div class="flex items-center justify-between gap-2">
								<div class="text-xs text-zinc-500">
									Due {new Date(e.plannedGraduationAt).toLocaleString()}
								</div>
								{#if editingExperimentId !== e.id}
									<Button
										size="sm"
										variant="secondary"
										onclick={() => (editingExperimentId = e.id)}>Edit</Button
									>
								{/if}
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
	{/if}
</div>
