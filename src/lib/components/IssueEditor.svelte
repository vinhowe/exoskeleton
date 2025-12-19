<script lang="ts">
	import Button from "$lib/components/ui/Button.svelte";

	let {
		title,
		description,
		mode = "edit",
		onSave,
		onCancel,
	} = $props<{
		title: string;
		description: string;
		mode?: "create" | "edit";
		onSave: (next: {
			title: string;
			description: string;
		}) => Promise<void> | void;
		onCancel: () => void;
	}>();

	let draftTitle = $state(title);
	let draftDescription = $state(description);

	$effect(() => {
		draftTitle = title;
		draftDescription = description;
	});

	const canSave = $derived(draftTitle.trim().length > 0);

	async function save() {
		if (!canSave) return;
		await onSave({ title: draftTitle.trim(), description: draftDescription });
	}

	function cancel() {
		draftTitle = title;
		draftDescription = description;
		onCancel();
	}
</script>

<div class="space-y-3">
	<div class="space-y-1">
		<div class="text-xs text-zinc-500">Title (required)</div>
		<input
			class="w-full border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 outline-none focus:border-zinc-700"
			bind:value={draftTitle}
			placeholder="Short summary…"
		/>
	</div>

	<div class="space-y-1">
		<div class="text-xs text-zinc-500">Description</div>
		<textarea
			class="min-h-[160px] w-full resize-y border border-zinc-800 bg-zinc-900 p-3 text-sm text-zinc-100 outline-none focus:border-zinc-700"
			bind:value={draftDescription}
			placeholder="Details…"
		></textarea>
	</div>

	<div class="flex items-center justify-end gap-2">
		<Button variant="secondary" onclick={cancel}>Cancel</Button>
		<Button variant="primary" disabled={!canSave} onclick={save}>
			{mode === "create" ? "Create" : "Save"}
		</Button>
	</div>
</div>
