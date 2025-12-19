<script lang="ts">
	import { onMount } from "svelte";
	import { dataLayer } from "$lib/dataLayer";
	import type { Issue, IssueComment } from "$lib/types";
	import Button from "$lib/components/ui/Button.svelte";
	import IssueEditor from "$lib/components/IssueEditor.svelte";

	let { data } = $props<{ data: { id: string } }>();

	let loading = $state(true);
	let issue = $state<Issue | null>(null);
	let comments = $state<IssueComment[]>([]);
	let isEditingIssue = $state(false);
	let isAddingComment = $state(false);
	let draftNewComment = $state("");
	let editingCommentId = $state<string | null>(null);
	let editingCommentBody = $state("");

	async function load() {
		loading = true;
		await dataLayer.init();
		issue = await dataLayer.getIssue(data.id);
		comments = issue ? await dataLayer.getIssueComments(issue.id) : [];
		loading = false;
	}

	function startEditIssue() {
		isEditingIssue = true;
	}

	function cancelEditIssue() {
		isEditingIssue = false;
	}

	async function saveIssue(next: { title: string; description: string }) {
		if (!issue) return;
		await dataLayer.updateIssue(issue.id, {
			name: next.title,
			bodyMd: next.description,
		});
		isEditingIssue = false;
		await load();
	}

	async function addComment() {
		if (!issue) return;
		const body = draftNewComment.trim();
		if (!body.length) return;
		await dataLayer.createIssueComment({ issueId: issue.id, bodyMd: body });
		draftNewComment = "";
		isAddingComment = false;
		await load();
	}

	async function saveComment(c: IssueComment) {
		await dataLayer.updateIssueComment(c.id, { bodyMd: c.bodyMd });
		await load();
	}

	async function deleteComment(id: string) {
		if (!confirm("Delete this comment?")) return;
		await dataLayer.deleteIssueComment(id);
		await load();
	}

	function startEditComment(c: IssueComment) {
		editingCommentId = c.id;
		editingCommentBody = c.bodyMd;
	}

	function cancelEditComment() {
		editingCommentId = null;
		editingCommentBody = "";
	}

	async function saveEditedComment(id: string) {
		await dataLayer.updateIssueComment(id, { bodyMd: editingCommentBody });
		cancelEditComment();
		await load();
	}

	async function close() {
		if (!issue) return;
		await dataLayer.closeIssue(issue.id);
		await load();
	}

	async function reopen() {
		if (!issue) return;
		await dataLayer.reopenIssue(issue.id);
		await load();
	}

	async function deleteIssue() {
		if (!issue) return;
		if (!confirm("Delete this issue?")) return;
		await dataLayer.deleteIssue(issue.id);
		window.location.href = "/issues";
	}

	onMount(load);
</script>

<div class="mx-auto max-w-4xl px-4 py-6 space-y-4">
	<div class="flex items-start justify-between gap-3">
		<div class="space-y-1">
			<a class="text-sm text-zinc-400 hover:text-zinc-200" href="/issues"
				>← Back to issues</a
			>
			<h1 class="text-xl font-semibold text-zinc-100">Issue</h1>
		</div>
		{#if issue}
			<div class="flex items-center gap-2">
				{#if issue.status === "open"}
					<Button variant="secondary" onclick={close}>Close</Button>
				{:else}
					<Button variant="secondary" onclick={reopen}>Reopen</Button>
				{/if}
				<Button variant="secondary" onclick={deleteIssue}>Delete</Button>
			</div>
		{/if}
	</div>

	{#if loading}
		<div class="text-sm text-zinc-400">Loading…</div>
	{:else if !issue}
		<div class="border border-zinc-800 bg-zinc-950 p-4 text-sm text-zinc-400">
			Issue not found (or deleted).
		</div>
	{:else}
		<div class="border border-zinc-800 bg-zinc-950 p-4 space-y-3">
			<div class="text-xs text-zinc-500">
				{issue.status} • created {new Date(issue.createdAt).toLocaleString()}
			</div>
			{#if isEditingIssue}
				<IssueEditor
					mode="edit"
					title={issue.name}
					description={issue.bodyMd}
					onSave={saveIssue}
					onCancel={cancelEditIssue}
				/>
			{:else}
				<div class="flex items-center justify-between gap-2">
					<div class="text-lg font-semibold text-zinc-100">
						{issue.name || "(untitled)"}
					</div>
					<Button variant="secondary" onclick={startEditIssue}>Edit</Button>
				</div>
				<div class="border border-zinc-800 bg-zinc-950 p-3">
					{#if issue.bodyMd.trim().length}
						<pre
							class="whitespace-pre-wrap text-sm text-zinc-100">{issue.bodyMd}</pre>
					{:else}
						<div class="text-sm text-zinc-500">(no description)</div>
					{/if}
				</div>
			{/if}
		</div>

		<div class="border border-zinc-800 bg-zinc-950 p-4 space-y-3">
			<div class="flex items-center justify-between">
				<h2 class="text-sm font-semibold text-zinc-100">Comments</h2>
				<div class="text-xs text-zinc-500">{comments.length}</div>
			</div>

			{#if !isAddingComment}
				<div class="flex justify-end">
					<Button
						variant="primary"
						onclick={() => {
							draftNewComment = "";
							isAddingComment = true;
						}}>Add comment</Button
					>
				</div>
			{:else}
				<div class="space-y-2">
					<textarea
						class="min-h-[90px] w-full resize-y border border-zinc-800 bg-zinc-900 p-3 text-sm text-zinc-100 outline-none focus:border-zinc-700"
						bind:value={draftNewComment}
						placeholder="Add a comment…"
					></textarea>
					<div class="flex items-center justify-end gap-2">
						<Button
							variant="secondary"
							onclick={() => {
								draftNewComment = "";
								isAddingComment = false;
							}}>Cancel</Button
						>
						<Button
							variant="primary"
							disabled={!draftNewComment.trim().length}
							onclick={addComment}>Add</Button
						>
					</div>
				</div>
			{/if}

			<div class="space-y-3">
				{#each comments as c (c.id)}
					<div class="border border-zinc-800 bg-zinc-900 p-3 space-y-2">
						<div class="flex items-center justify-between gap-3">
							<div class="text-xs text-zinc-500">
								{new Date(c.createdAt).toLocaleString()}
							</div>
							<div class="flex items-center gap-2">
								<Button
									size="sm"
									variant="ghost"
									onclick={() => startEditComment(c)}
								>
									Edit
								</Button>
								<Button
									size="sm"
									variant="ghost"
									onclick={() => deleteComment(c.id)}
								>
									Delete
								</Button>
							</div>
						</div>
						{#if editingCommentId === c.id}
							<textarea
								class="min-h-[90px] w-full resize-y border border-zinc-800 bg-zinc-950 p-2 text-sm text-zinc-100 outline-none focus:border-zinc-700"
								bind:value={editingCommentBody}
								placeholder="Edit comment…"
							></textarea>
							<div class="flex items-center justify-end gap-2">
								<Button variant="secondary" onclick={cancelEditComment}
									>Cancel</Button
								>
								<Button
									variant="primary"
									onclick={() => saveEditedComment(c.id)}>Save</Button
								>
							</div>
						{:else if c.bodyMd.trim().length}
							<pre
								class="whitespace-pre-wrap text-sm text-zinc-100">{c.bodyMd}</pre>
						{:else}
							<div class="text-sm text-zinc-500">(empty)</div>
						{/if}
					</div>
				{/each}
			</div>
		</div>
	{/if}
</div>
