import { sveltekit } from "@sveltejs/kit/vite";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, type Plugin } from "vite";

function crossOriginIsolationHeaders(): Plugin {
	const headers: Record<string, string> = {
		"Cross-Origin-Opener-Policy": "same-origin",
		"Cross-Origin-Embedder-Policy": "require-corp",
	};

	const apply = (middlewares: { use: (fn: any) => void }) => {
		middlewares.use(
			(
				_req: unknown,
				res: { setHeader: (k: string, v: string) => void },
				next: () => void
			) => {
				for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
				next();
			}
		);
	};

	return {
		name: "cross-origin-isolation-headers",
		configureServer(server) {
			apply(server.middlewares);
		},
		configurePreviewServer(server) {
			apply(server.middlewares);
		},
	};
}

export default defineConfig({
	plugins: [crossOriginIsolationHeaders(), tailwindcss(), sveltekit()],
	worker: {
		// Vite defaults to "iife" for workers, but IIFE/UMD are incompatible with code-splitting.
		// Some dependencies (or your worker graph) trigger code-splitting, so force an ES module worker bundle.
		format: "es",
	},
	server: {
		headers: {
			"Cross-Origin-Opener-Policy": "same-origin",
			"Cross-Origin-Embedder-Policy": "require-corp",
		},
	},
	preview: {
		headers: {
			"Cross-Origin-Opener-Policy": "same-origin",
			"Cross-Origin-Embedder-Policy": "require-corp",
		},
	},
	optimizeDeps: {
		exclude: ["sqlocal"],
	},
});
