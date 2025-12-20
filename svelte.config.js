import adapter from "@sveltejs/adapter-static";
import { vitePreprocess } from "@sveltejs/vite-plugin-svelte";

/** @type {import('@sveltejs/kit').Config} */
const config = {
	compilerOptions: {
		runes: true,
	},
	preprocess: vitePreprocess(),
	kit: {
		adapter: adapter({
			fallback: "404.html",
			precompress: true, // Highly recommended for Cloudflare performance
		}),
		alias: {
			$lib: "src/lib",
		},
	},
};

export default config;
