<script lang="ts">
	import Button from "$lib/components/ui/Button.svelte";
	import {
		downloadDatabaseBackup,
		importDatabaseBackup,
	} from "$lib/db/transfer";

	let importing = $state(false);
	let exporting = $state(false);
	let error: string | null = $state(null);
	let fileInput: HTMLInputElement | null = $state(null);
	let isDragOver = $state(false);

	async function onExport() {
		error = null;
		exporting = true;
		try {
			await downloadDatabaseBackup();
		} catch (e) {
			error = e instanceof Error ? e.message : String(e);
		} finally {
			exporting = false;
		}
	}

	function onPickImport() {
		error = null;
		fileInput?.click();
	}

	async function importFile(file: File) {
		const ok = confirm(
			"Import will replace your current local database (OPFS). This cannot be undone unless you exported a backup first.\n\nContinue?",
		);
		if (!ok) return;

		importing = true;
		error = null;
		try {
			await importDatabaseBackup(file);
			// Stores/connections may be holding old state; safest is a hard reload.
			location.reload();
		} catch (err) {
			error = err instanceof Error ? err.message : String(err);
		} finally {
			importing = false;
		}
	}

	async function onFilePicked(e: Event) {
		const input = e.target as HTMLInputElement;
		const file = input.files?.[0] ?? null;
		// Allow selecting the same file again later.
		input.value = "";
		if (!file) return;
		await importFile(file);
	}

	function onDragOver(e: DragEvent) {
		e.preventDefault();
		if (exporting || importing) return;
		isDragOver = true;
	}

	function onDragLeave() {
		isDragOver = false;
	}

	async function onDrop(e: DragEvent) {
		e.preventDefault();
		isDragOver = false;
		if (exporting || importing) return;
		const file = e.dataTransfer?.files?.[0] ?? null;
		if (!file) return;
		await importFile(file);
	}
</script>

<main class="mx-auto max-w-2xl px-4 py-6 text-zinc-200">
	<h1 class="text-xl font-semibold text-zinc-100">Data</h1>
	<p class="mt-2 text-sm text-zinc-400">
		Export/download a backup of your local SQLite DB, or import/restore from a
		previous backup.
	</p>

	{#if error}
		<div
			class="mt-4 border border-red-900 bg-red-950/40 px-3 py-2 text-sm text-red-200"
		>
			{error}
		</div>
	{/if}

	<section class="mt-6 space-y-3">
		<div class="flex items-center gap-2">
			<Button
				variant="primary"
				disabled={exporting || importing}
				onclick={onExport}
			>
				Export DB
			</Button>
			<Button
				variant="secondary"
				disabled={exporting || importing}
				onclick={onPickImport}
			>
				Import DB
			</Button>
			<input
				bind:this={fileInput}
				type="file"
				accept=".sqlite,.sqlite3,application/x-sqlite3"
				class="hidden"
				onchange={onFilePicked}
			/>
		</div>

		<div
			class="rounded border border-dashed px-4 py-6 text-sm transition-colors {isDragOver
				? 'border-emerald-500 bg-emerald-500/10 text-emerald-200'
				: 'border-zinc-800 bg-zinc-950/30 text-zinc-300'} {exporting ||
			importing
				? 'opacity-50'
				: ''}"
			role="button"
			tabindex={exporting || importing ? -1 : 0}
			aria-disabled={exporting || importing}
			ondragover={onDragOver}
			ondragenter={onDragOver}
			ondragleave={onDragLeave}
			ondrop={onDrop}
			onclick={() => !(exporting || importing) && onPickImport()}
			onkeydown={(e) => {
				if (exporting || importing) return;
				if (e.key === "Enter" || e.key === " ") {
					e.preventDefault();
					onPickImport();
				}
			}}
		>
			<p class="font-medium">
				Drag & drop a .sqlite/.sqlite3 file here to import
			</p>
			<p class="mt-1 text-xs text-zinc-500">
				This will overwrite your local database and reload the app.
			</p>
		</div>
	</section>
</main>
