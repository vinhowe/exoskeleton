// Schedule configuration - easily adjustable
export const SCHEDULE_START_HOUR = 8; // 8am
export const SCHEDULE_END_HOUR = 24; // midnight (24 = 12am next day)

// Derived constants
export const SCHEDULE_HOURS = SCHEDULE_END_HOUR - SCHEDULE_START_HOUR;
export const MINUTES_PER_SLOT = 5;
export const SLOTS_PER_HOUR = 60 / MINUTES_PER_SLOT;
export const TOTAL_SLOTS = SCHEDULE_HOURS * SLOTS_PER_HOUR;

// Timeline special-case: never allow a value that would land exactly on 12:00am (next day).
// We treat "end of day" as inclusive at 11:59pm for timeline interactions & rendering.
const END_OF_DAY_CLAMP_MS = 60 * 1000;

// Pixel height per slot (used for positioning blocks)
// Keep hour height roughly 48px like before by shrinking slot height
export const SLOT_HEIGHT_PX = 4;
export const HOUR_HEIGHT_PX = SLOT_HEIGHT_PX * SLOTS_PER_HOUR;
export const TOTAL_HEIGHT_PX = SCHEDULE_HOURS * HOUR_HEIGHT_PX;

/**
 * Convert epoch ms to slot position (0-based from schedule start)
 */
export function msToSlotPosition(ms: number): number {
	const date = new Date(ms);
	const hours = date.getHours();
	const minutes = date.getMinutes();
	const totalMinutes = (hours - SCHEDULE_START_HOUR) * 60 + minutes;
	return totalMinutes / MINUTES_PER_SLOT;
}

/**
 * Convert slot position to pixel offset from top
 */
export function slotToPixels(slot: number): number {
	return slot * SLOT_HEIGHT_PX;
}

/**
 * Convert epoch ms to pixel offset from top of timeline
 */
export function msToPixels(ms: number): number {
	return slotToPixels(msToSlotPosition(ms));
}

/**
 * Convert pixel offset to epoch ms for a given day
 */
export function pixelsToMs(pixels: number, day: string): number {
	const slot = pixels / SLOT_HEIGHT_PX;
	const totalMinutes = slot * MINUTES_PER_SLOT;
	const hours = Math.floor(totalMinutes / 60) + SCHEDULE_START_HOUR;
	const minutes = Math.floor(totalMinutes % 60);
	// Append T00:00:00 to parse as local time, not UTC
	const date = new Date(day + "T00:00:00");
	// If the computed time would be 24:00 (12am next day), clamp to 23:59.
	// This prevents crossing the day barrier at the bottom of the timeline.
	if (hours >= SCHEDULE_END_HOUR) {
		return dayEndInclusiveMs(day);
	}
	if (hours < SCHEDULE_START_HOUR) {
		return dayStartMs(day);
	}
	date.setHours(hours, minutes, 0, 0);
	return clampToScheduleRange(date.getTime(), day);
}

/**
 * Snap pixel value down to the previous slot boundary
 */
export function snapToSlot(
	pixels: number,
	minutes: number = MINUTES_PER_SLOT
): number {
	const snapHeightPx = SLOT_HEIGHT_PX * (minutes / MINUTES_PER_SLOT);
	const slot = Math.floor(pixels / snapHeightPx);
	return slot * snapHeightPx;
}

/**
 * Get the day string (YYYY-MM-DD) for an epoch ms
 */
export function msToDay(ms: number): string {
	// Use local calendar day to avoid UTC offset shifts around midnight.
	const d = new Date(ms);
	const year = d.getFullYear();
	const month = String(d.getMonth() + 1).padStart(2, "0");
	const day = String(d.getDate()).padStart(2, "0");
	return `${year}-${month}-${day}`;
}

/**
 * Get start of day in epoch ms
 */
export function dayStartMs(day: string): number {
	// Append T00:00:00 to parse as local time, not UTC
	const date = new Date(day + "T00:00:00");
	date.setHours(SCHEDULE_START_HOUR, 0, 0, 0);
	return date.getTime();
}

/**
 * Get end of day in epoch ms
 */
export function dayEndMs(day: string): number {
	// Append T00:00:00 to parse as local time, not UTC
	const date = new Date(day + "T00:00:00");
	date.setHours(SCHEDULE_END_HOUR, 0, 0, 0);
	return date.getTime();
}

/**
 * Inclusive end-of-day for the timeline (11:59pm), to avoid hitting 12:00am next day.
 */
export function dayEndInclusiveMs(day: string): number {
	return dayEndMs(day) - END_OF_DAY_CLAMP_MS;
}

/**
 * Clamp an epoch ms to the schedule range for a given day:
 * [dayStartMs(day), dayEndInclusiveMs(day)]
 */
export function clampToScheduleRange(ms: number, day: string): number {
	return Math.max(dayStartMs(day), Math.min(ms, dayEndInclusiveMs(day)));
}

/**
 * Format hour for display (e.g., "8am", "12pm", "5pm")
 */
export function formatHour(hour: number): string {
	if (hour === 0 || hour === 24) return "12am";
	if (hour === 12) return "12pm";
	if (hour < 12) return `${hour}am`;
	return `${hour - 12}pm`;
}

/**
 * Format time for display (e.g., "8:30am")
 */
export function formatTime(ms: number): string {
	const date = new Date(ms);
	const hours = date.getHours();
	const minutes = date.getMinutes();
	const period = hours >= 12 ? "pm" : "am";
	const displayHours = hours === 0 ? 12 : hours > 12 ? hours - 12 : hours;
	if (minutes === 0) return `${displayHours}${period}`;
	return `${displayHours}:${minutes.toString().padStart(2, "0")}${period}`;
}

/**
 * Format duration in minutes to human readable
 */
export function formatDuration(minutes: number): string {
	if (minutes < 60) return `${minutes}m`;
	const hours = Math.floor(minutes / 60);
	const mins = minutes % 60;
	if (mins === 0) return `${hours}h`;
	return `${hours}h ${mins}m`;
}
