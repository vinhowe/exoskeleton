<script lang="ts">
	import Button from "$lib/components/ui/Button.svelte";

	let {
		title,
		body,
		mode = "edit",
		titleLabel = "Title (required)",
		bodyLabel = "Body (optional)",
		titlePlaceholder = "Short title…",
		bodyPlaceholder = "Details…",
		primaryLabel,
		onSave,
		onCancel,
	} = $props<{
		title: string;
		body: string;
		mode?: "create" | "edit";
		titleLabel?: string;
		bodyLabel?: string;
		titlePlaceholder?: string;
		bodyPlaceholder?: string;
		primaryLabel?: string;
		onSave: (next: { title: string; body: string }) => Promise<void> | void;
		onCancel: () => void;
	}>();

	let draftTitle = $state(title);
	let draftBody = $state(body);
	let titleError = $state<string | null>(null);

	$effect(() => {
		draftTitle = title;
		draftBody = body;
		titleError = null;
	});

	async function save() {
		const trimmed = draftTitle.trim();
		if (!trimmed.length) {
			titleError = "Title is required.";
			return;
		}
		titleError = null;
		await onSave({ title: trimmed, body: draftBody });
	}

	function cancel() {
		draftTitle = title;
		draftBody = body;
		titleError = null;
		onCancel();
	}
</script>

<div class="space-y-3">
	<div class="space-y-1">
		<div class="text-xs text-zinc-500">{titleLabel}</div>
		<input
			class="w-full border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 outline-none focus:border-zinc-700"
			bind:value={draftTitle}
			placeholder={titlePlaceholder}
		/>
		{#if titleError}
			<div class="text-xs text-red-400">{titleError}</div>
		{/if}
	</div>

	<div class="space-y-1">
		<div class="text-xs text-zinc-500">{bodyLabel}</div>
		<textarea
			class="min-h-[140px] w-full resize-y border border-zinc-800 bg-zinc-900 p-3 text-sm text-zinc-100 outline-none focus:border-zinc-700"
			bind:value={draftBody}
			placeholder={bodyPlaceholder}
		></textarea>
	</div>

	<div class="flex items-center justify-end gap-2">
		<Button variant="secondary" onclick={cancel}>Cancel</Button>
		<Button variant="primary" onclick={save}>
			{primaryLabel ?? (mode === "create" ? "Create" : "Save")}
		</Button>
	</div>
</div>
