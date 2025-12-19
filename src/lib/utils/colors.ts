// Color palette for tasks - vibrant colors that work well on dark backgrounds
const TASK_COLORS = [
	"#f43f5e", // rose
	"#ec4899", // pink
	"#a855f7", // purple
	"#6366f1", // indigo
	"#3b82f6", // blue
	"#06b6d4", // cyan
	"#10b981", // emerald
	"#84cc16", // lime
	"#eab308", // yellow
	"#f97316", // orange
] as const;

// Gray color for blocks without tasks
export const UNASSIGNED_COLOR = "#6b7280";

/**
 * Simple hash function for strings
 */
function hashString(str: string): number {
	let hash = 0;
	for (let i = 0; i < str.length; i++) {
		const char = str.charCodeAt(i);
		hash = (hash << 5) - hash + char;
		hash = hash & hash; // Convert to 32bit integer
	}
	return Math.abs(hash);
}

/**
 * Get a consistent color for a task based on its ID
 */
export function getTaskColor(taskId: string | null): string {
	if (!taskId) return UNASSIGNED_COLOR;
	const index = hashString(taskId) % TASK_COLORS.length;
	return TASK_COLORS[index];
}

/**
 * Convert hex color to rgba with specified opacity
 */
export function hexToRgba(hex: string, opacity: number): string {
	const r = parseInt(hex.slice(1, 3), 16);
	const g = parseInt(hex.slice(3, 5), 16);
	const b = parseInt(hex.slice(5, 7), 16);
	return `rgba(${r}, ${g}, ${b}, ${opacity})`;
}
