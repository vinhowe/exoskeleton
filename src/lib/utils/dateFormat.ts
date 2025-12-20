export function formatDayHeader(day: string, locale = "en-US"): string {
	// Parse YYYY-MM-DD as local midnight (not UTC) to avoid off-by-one in negative timezones.
	const date = new Date(day.includes("T") ? day : `${day}T00:00:00`);
	const weekday = date.toLocaleDateString(locale, { weekday: "short" });
	const md = date.toLocaleDateString(locale, {
		month: "short",
		day: "numeric",
	});
	return `${weekday} ${md}`;
}
