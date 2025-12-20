<script lang="ts">
</script>

{#snippet navLink(href: string, label: string)}
	<a
		class="px-1.5 py-1 text-xs text-zinc-300 hover:bg-zinc-900 hover:text-zinc-100"
		{href}>{label}</a
	>
{/snippet}

<nav class="border-b border-zinc-900 bg-zinc-950">
	<div class="mx-auto flex items-center gap-1 px-1 py-1">
		{@render navLink("/", "Home")}
		{@render navLink("/issues", "Issues")}
		{@render navLink("/experiments", "Experiments")}
		{@render navLink("/checkin", "Check-in")}
		{@render navLink("/iteration-review", "Iteration review")}
		{@render navLink("/data", "Data")}
	</div>
</nav>
