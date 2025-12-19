<script lang="ts">
	import { onMount } from "svelte";
	import { goto } from "$app/navigation";
	import { reviewStore } from "$lib/stores/reviewStore.svelte";
	import { formatTime } from "$lib/utils/scheduleConfig";
	import { CalendarClock, CheckSquare } from "@lucide/svelte";
	import Button from "$lib/components/ui/Button.svelte";

	const store = reviewStore;

	onMount(() => {
		store.loadData();
	});

	async function openCheckin() {
		await store.ensureTodayCheckin();
		await goto("/checkin");
	}

	async function openIterationReview() {
		await store.ensureCurrentIterationReview();
		await goto("/iteration-review");
	}
</script>

{#if !store.loading && (store.checkinDue || store.iterationReviewDue)}
	<div
		class="sticky top-0 z-50 border-b border-zinc-800 bg-zinc-950/90 backdrop-blur"
	>
		<div
			class="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3"
		>
			<div class="flex flex-wrap items-center gap-3">
				{#if store.checkinDue}
					<div
						class="inline-flex items-center gap-2 rounded-md bg-zinc-900 px-3 py-1.5 text-sm"
					>
						<CheckSquare class="h-4 w-4 text-emerald-400" />
						<span class="text-zinc-100">Daily check-in due</span>
						{#if store.appState}
							<span class="text-zinc-400">
								(by {formatTime(
									new Date().setHours(store.appState.dailyCheckinHour, 0, 0, 0),
								)})
							</span>
						{/if}
					</div>
				{/if}

				{#if store.iterationReviewDue}
					<div
						class="inline-flex items-center gap-2 rounded-md bg-zinc-900 px-3 py-1.5 text-sm"
					>
						<CalendarClock class="h-4 w-4 text-indigo-400" />
						<span class="text-zinc-100">Iteration review due</span>
						{#if store.iterationEndAt !== null}
							<span class="text-zinc-400"
								>(end {formatTime(store.iterationEndAt)})</span
							>
						{/if}
					</div>
				{/if}
			</div>

			<div class="flex items-center gap-2">
				{#if store.checkinDue}
					<Button variant="primary" onclick={openCheckin}>Open check-in</Button>
				{/if}
				{#if store.iterationReviewDue}
					<Button variant="secondary" onclick={openIterationReview}
						>Open review</Button
					>
				{/if}
			</div>
		</div>
	</div>
{/if}
