<script lang="ts">
	import Button from "$lib/components/ui/Button.svelte";

	let {
		value,
		placeholder = "",
		multiline = true,
		required = false,
		saveLabel = "Save",
		cancelLabel = "Cancel",
		onSave,
		onCancel,
	} = $props<{
		value: string;
		placeholder?: string;
		multiline?: boolean;
		required?: boolean;
		saveLabel?: string;
		cancelLabel?: string;
		onSave: (next: string) => Promise<void> | void;
		onCancel?: () => void;
	}>();

	let draft = $state(value);

	$effect(() => {
		// Parent value is the source of truth when the editor is mounted.
		draft = value;
	});

	function cancel() {
		draft = value;
		onCancel?.();
	}

	async function save() {
		const next = draft;
		if (required && !next.trim().length) return;
		await onSave(next);
	}
</script>

<div class="space-y-2">
	{#if multiline}
		<textarea
			class="min-h-[140px] w-full resize-y border border-zinc-800 bg-zinc-900 p-3 text-sm text-zinc-100 outline-none focus:border-zinc-700"
			bind:value={draft}
			{placeholder}
		></textarea>
	{:else}
		<input
			class="w-full border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 outline-none focus:border-zinc-700"
			bind:value={draft}
			{placeholder}
		/>
	{/if}

	<div class="flex items-center justify-end gap-2">
		<Button variant="secondary" onclick={cancel}>{cancelLabel}</Button>
		<Button
			variant="primary"
			disabled={required && !draft.trim().length}
			onclick={save}
		>
			{saveLabel}
		</Button>
	</div>
</div>
