<script lang="ts">
	type Variant = "primary" | "secondary" | "danger" | "ghost";
	type Size = "sm" | "md";

	let {
		variant = "secondary",
		size = "md",
		disabled = false,
		type = "button",
		onclick,
		class: className = "",
		children,
	} = $props<{
		variant?: Variant;
		size?: Size;
		disabled?: boolean;
		type?: "button" | "submit" | "reset";
		onclick?: (e: MouseEvent) => void;
		class?: string;
		children?: import("svelte").Snippet;
	}>();

	const base =
		"inline-flex items-center justify-center gap-2 border px-3 py-1.5 text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed";
	const sizes: Record<Size, string> = {
		sm: "px-2 py-1 text-xs",
		md: "px-3 py-1.5 text-sm",
	};
	const variants: Record<Variant, string> = {
		primary:
			"border-emerald-500 bg-emerald-500 text-zinc-950 hover:bg-emerald-400 hover:border-emerald-400",
		secondary: "border-zinc-800 bg-zinc-900 text-zinc-200 hover:bg-zinc-800",
		danger:
			"border-red-600 bg-red-600 text-white hover:bg-red-500 hover:border-red-500",
		ghost:
			"border-transparent bg-transparent text-zinc-300 hover:bg-zinc-900 hover:text-zinc-100",
	};

	const classes =
		`${base} ${sizes[size as Size]} ${variants[variant as Variant]} ${className}`.trim();
</script>

<button class={classes} {disabled} {type} {onclick}>
	{#if children}{@render children()}{/if}
</button>
