<script lang="ts">
	import { onDestroy, onMount } from "svelte";
	import { dataLayer } from "$lib/dataLayer";
	import type {
		AppState,
		Commitment,
		Experiment,
		Issue,
		IterationReview,
	} from "$lib/types";
	import { getNextIterationEndAt } from "$lib/utils/reviewSchedule";
	import { reviewStore } from "$lib/stores/reviewStore.svelte";
	import Button from "$lib/components/ui/Button.svelte";
	import EditableTextBlock from "$lib/components/ui/EditableTextBlock.svelte";
	import TitleBodyEditor from "$lib/components/TitleBodyEditor.svelte";

	let loading = $state(true);
	let appState = $state<AppState | null>(null);
	let iterationEndAt = $state<number | null>(null);
	let nextIterationEndAt = $state<number | null>(null);
	let nowMs = $state(Date.now());

	let review = $state<IterationReview | null>(null);
	let experiments = $state<Experiment[]>([]);
	let issues = $state<Issue[]>([]);
	let commitments = $state<Commitment[]>([]);
	let canComplete = $state(false);

	let newExperimentTitle = $state("");
	let newExperimentBody = $state("");
	let isEditingReview = $state(false);
	let editingExperimentId = $state<string | null>(null);

	function toDateTimeLocal(ms: number) {
		const d = new Date(ms);
		const yyyy = d.getFullYear();
		const mm = String(d.getMonth() + 1).padStart(2, "0");
		const dd = String(d.getDate()).padStart(2, "0");
		const hh = String(d.getHours()).padStart(2, "0");
		const mi = String(d.getMinutes()).padStart(2, "0");
		return `${yyyy}-${mm}-${dd}T${hh}:${mi}`;
	}

	async function load() {
		loading = true;
		await dataLayer.init();
		appState = await dataLayer.getAppState();
		iterationEndAt = appState.nextIterationReviewAt;
		nextIterationEndAt =
			iterationEndAt === null
				? null
				: getNextIterationEndAt({
						iterationEndAt,
						iterationLengthWeeks: appState.iterationLengthWeeks,
					});

		if (iterationEndAt !== null) {
			review = await dataLayer.getOrCreateIterationReview(iterationEndAt);
			canComplete = await dataLayer.canCompleteIterationReview(iterationEndAt);
		} else {
			review = null;
			canComplete = false;
		}

		const [exps, topIssues, comms] = await Promise.all([
			dataLayer.getExperiments({ status: "active" }),
			dataLayer.getIssues({ includeClosed: false, limit: 10 }),
			dataLayer.getCommitments({ status: "active" }),
		]);
		experiments = exps;
		issues = topIssues;
		commitments = comms;
		loading = false;
	}

	const dueExperiments = $derived.by(() => {
		const endAt = iterationEndAt;
		if (endAt === null) return [];
		return experiments.filter((e) => e.plannedGraduationAt <= endAt);
	});

	async function saveReview(next: string) {
		if (!review) return;
		await dataLayer.updateIterationReview(review.iterationEndAt, {
			reviewMd: next,
		});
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

	async function graduate(e: Experiment) {
		await dataLayer.graduateExperimentToCommitment(e.id);
		await load();
	}

	async function defer(e: Experiment) {
		if (nextIterationEndAt === null) return;
		await dataLayer.deferExperiment(e.id, nextIterationEndAt);
		await load();
	}

	async function closeExperiment(e: Experiment) {
		await dataLayer.closeExperiment(e.id);
		await load();
	}

	async function closeIssue(id: string) {
		await dataLayer.closeIssue(id);
		await load();
	}

	async function createNextExperiment() {
		if (nextIterationEndAt === null) return;
		await dataLayer.createExperiment({
			title: newExperimentTitle.trim(),
			bodyMdCurrent: newExperimentBody,
			plannedGraduationAt: nextIterationEndAt,
		});
		newExperimentTitle = "";
		newExperimentBody = "";
		await load();
	}

	function cancelCreateNextExperiment() {
		newExperimentTitle = "";
		newExperimentBody = "";
	}

	async function renewCommitment(id: string) {
		await dataLayer.renewCommitment(id);
		await load();
	}

	async function endCommitment(id: string) {
		await dataLayer.endCommitment(id);
		await load();
	}

	async function workshopCommitment(id: string) {
		if (nextIterationEndAt === null) return;
		await dataLayer.workshopCommitmentToExperiment({
			commitmentId: id,
			nextPlannedGraduationAt: nextIterationEndAt,
		});
		await load();
	}

	async function updateIterationLengthWeeks(val: number) {
		await dataLayer.setIterationConfig({ iterationLengthWeeks: val });
		await load();
		await reviewStore.loadData();
	}

	async function updateNextIterationReviewAt(val: string) {
		const ms = new Date(val).getTime();
		await dataLayer.setIterationConfig({ nextIterationReviewAt: ms });
		await load();
		await reviewStore.loadData();
	}

	async function complete() {
		if (!review) return;
		await dataLayer.completeIterationReview(review.iterationEndAt);
		await reviewStore.loadData();
		await load();
	}

	onMount(load);
	if (typeof window !== "undefined") {
		const id = setInterval(() => (nowMs = Date.now()), 60_000);
		onDestroy(() => clearInterval(id));
	}
</script>

<div class="mx-auto max-w-5xl px-4 py-6 space-y-6">
	<div class="space-y-1">
		<h1 class="text-xl font-semibold text-zinc-100">Iteration review</h1>
		<p class="text-sm text-zinc-400">
			Resolve all due experiments, review top issues, and decide what to carry
			forward.
		</p>
	</div>

	{#if loading}
		<div class="text-sm text-zinc-400">Loading…</div>
	{:else if !appState || iterationEndAt === null}
		<div class="border border-zinc-800 bg-zinc-950 p-4 text-sm text-zinc-400">
			No iteration schedule configured.
		</div>
	{:else}
		<div class="border border-zinc-800 bg-zinc-950 p-4 space-y-3">
			<h2 class="text-sm font-semibold text-zinc-100">Schedule</h2>
			<div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
				<label class="space-y-1 text-sm text-zinc-300">
					<div class="text-xs text-zinc-500">Iteration length (weeks)</div>
					<input
						class="w-full border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 outline-none focus:border-zinc-700"
						type="number"
						min="1"
						max="52"
						value={appState.iterationLengthWeeks}
						onchange={(e) =>
							updateIterationLengthWeeks(
								Number((e.currentTarget as HTMLInputElement).value),
							)}
					/>
				</label>
				<label class="space-y-1 text-sm text-zinc-300">
					<div class="text-xs text-zinc-500">Next iteration review at</div>
					<input
						class="w-full border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 outline-none focus:border-zinc-700"
						type="datetime-local"
						value={toDateTimeLocal(iterationEndAt)}
						onchange={(e) =>
							updateNextIterationReviewAt(
								(e.currentTarget as HTMLInputElement).value,
							)}
					/>
					{#if iterationEndAt !== null}
						{@const diffDays = Math.ceil(
							(iterationEndAt - nowMs) / (24 * 60 * 60 * 1000),
						)}
						<div class="text-xs text-zinc-500">
							{#if diffDays > 0}
								In {diffDays} day{diffDays === 1 ? "" : "s"}
							{:else if diffDays === 0}
								Today
							{:else}
								Overdue by {Math.abs(diffDays)} day{Math.abs(diffDays) === 1
									? ""
									: "s"}
							{/if}
						</div>
					{/if}
				</label>
			</div>
			<div class="text-xs text-zinc-500">
				Editing “next review” re-anchors the schedule; future iterations are
				inferred from that and the week length.
			</div>
		</div>

		<div class="border border-zinc-800 bg-zinc-950 p-4 space-y-3">
			<div class="flex flex-wrap items-center justify-between gap-3">
				<h2 class="text-sm font-semibold text-zinc-100">
					Experiments due this iteration
				</h2>
				<div class="text-xs text-zinc-500">{dueExperiments.length} due</div>
			</div>

			{#if dueExperiments.length === 0}
				<div class="text-sm text-zinc-400">No experiments due.</div>
			{:else}
				<div class="space-y-3">
					{#each dueExperiments as e (e.id)}
						<div class="border border-zinc-800 bg-zinc-900 p-3 space-y-2">
							<div class="flex flex-wrap items-center justify-between gap-2">
								<div class="text-xs text-zinc-500">
									Due {new Date(e.plannedGraduationAt).toLocaleString()}
								</div>
								<div class="flex items-center gap-2">
									{#if editingExperimentId !== e.id}
										<Button
											size="sm"
											variant="secondary"
											onclick={() => (editingExperimentId = e.id)}>Edit</Button
										>
									{/if}
									<Button
										size="sm"
										variant="secondary"
										onclick={() => graduate(e)}>Graduate</Button
									>
									<Button size="sm" variant="secondary" onclick={() => defer(e)}
										>Defer</Button
									>
									<Button
										size="sm"
										variant="secondary"
										onclick={() => closeExperiment(e)}>Close</Button
									>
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

		<div class="border border-zinc-800 bg-zinc-950 p-4 space-y-3">
			<h2 class="text-sm font-semibold text-zinc-100">Top issues</h2>
			{#if issues.length === 0}
				<div class="text-sm text-zinc-400">No open issues.</div>
			{:else}
				<div class="space-y-2">
					{#each issues as i (i.id)}
						<div
							class="flex items-center justify-between gap-3 border border-zinc-800 bg-zinc-900 px-3 py-2"
						>
							<a
								class="min-w-0 flex-1 truncate text-sm text-zinc-100"
								href={`/issues/${i.id}`}>{i.name || "(untitled)"}</a
							>
							<Button
								size="sm"
								variant="secondary"
								onclick={() => closeIssue(i.id)}>Close</Button
							>
						</div>
					{/each}
				</div>
			{/if}
			<a class="text-xs text-zinc-400 hover:text-zinc-200" href="/issues"
				>All issues →</a
			>
		</div>

		<div class="border border-zinc-800 bg-zinc-950 p-4 space-y-3">
			<h2 class="text-sm font-semibold text-zinc-100">
				Create next-iteration experiment
			</h2>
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
					await createNextExperiment();
				}}
				onCancel={cancelCreateNextExperiment}
			/>
		</div>

		<div class="border border-zinc-800 bg-zinc-950 p-4 space-y-3">
			<h2 class="text-sm font-semibold text-zinc-100">Commitments</h2>
			{#if commitments.length === 0}
				<div class="text-sm text-zinc-400">No active commitments.</div>
			{:else}
				<div class="space-y-3">
					{#each commitments as c (c.id)}
						<div class="border border-zinc-800 bg-zinc-900 p-3 space-y-2">
							<div class="flex flex-wrap items-center justify-between gap-2">
								<div class="text-xs text-zinc-500">
									Created {new Date(c.createdAt).toLocaleString()}
								</div>
								<div class="flex items-center gap-2">
									<Button
										size="sm"
										variant="secondary"
										onclick={() => renewCommitment(c.id)}>Renew</Button
									>
									<Button
										size="sm"
										variant="secondary"
										onclick={() => workshopCommitment(c.id)}>Workshop</Button
									>
									<Button
										size="sm"
										variant="secondary"
										onclick={() => endCommitment(c.id)}>End</Button
									>
								</div>
							</div>
							<div class="text-sm font-semibold text-zinc-100">
								{c.title || "(untitled)"}
							</div>
							{#if c.bodyMdCurrent.trim().length}
								<pre class="whitespace-pre-wrap text-sm text-zinc-100">
{c.bodyMdCurrent}</pre>
							{:else}
								<div class="text-sm text-zinc-500">(no body)</div>
							{/if}
						</div>
					{/each}
				</div>
			{/if}
		</div>

		<div class="border border-zinc-800 bg-zinc-950 p-4 space-y-3">
			<h2 class="text-sm font-semibold text-zinc-100">Overall review</h2>
			{#if !review}
				<div class="text-sm text-zinc-400">No review record.</div>
			{:else}
				<div class="space-y-2">
					<div class="flex items-center justify-between gap-2">
						<div class="text-xs text-zinc-500">Review</div>
						{#if !isEditingReview}
							<Button
								size="sm"
								variant="secondary"
								onclick={() => (isEditingReview = true)}>Edit</Button
							>
						{/if}
					</div>

					{#if isEditingReview}
						<EditableTextBlock
							value={review.reviewMd}
							placeholder="What happened this iteration? What will you change next?"
							onSave={async (next) => {
								await saveReview(next);
								isEditingReview = false;
							}}
							onCancel={() => (isEditingReview = false)}
						/>
					{:else}
						<div class="border border-zinc-800 bg-zinc-950 p-3">
							{#if review.reviewMd.trim().length}
								<pre class="whitespace-pre-wrap text-sm text-zinc-100">
{review.reviewMd}</pre>
							{:else}
								<div class="text-sm text-zinc-500">(empty)</div>
							{/if}
						</div>
					{/if}
				</div>

				<div class="flex items-center justify-between gap-3 pt-2">
					<div class="text-xs text-zinc-500">
						{#if review.completedAt !== null}
							Completed {new Date(review.completedAt).toLocaleString()}
						{:else if !canComplete}
							Complete is disabled until all due experiments are actioned.
						{/if}
					</div>
					<Button
						variant="secondary"
						onclick={complete}
						disabled={!canComplete || review.completedAt !== null}
					>
						Complete iteration review
					</Button>
				</div>
			{/if}
		</div>
	{/if}
</div>
