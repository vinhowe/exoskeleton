<script lang="ts">
	import "../app.css";
	import DueBanner from "$lib/components/DueBanner.svelte";
	import AppNav from "$lib/components/AppNav.svelte";

	let { children } = $props();
</script>

<DueBanner />
<AppNav />
{@render children()}
