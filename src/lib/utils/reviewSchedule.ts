import type { AppState, DailyCheckin, IterationReview } from "$lib/types";
import { msToDay } from "$lib/utils/scheduleConfig";

export function dayAtLocalHourMs(day: string, hourLocal: number): number {
	const d = new Date(`${day}T00:00:00`);
	d.setHours(hourLocal, 0, 0, 0);
	return d.getTime();
}

export function todayAtLocalHourMs(
	hourLocal: number,
	nowMs = Date.now()
): number {
	return dayAtLocalHourMs(msToDay(nowMs), hourLocal);
}

export function getTodayDayString(nowMs = Date.now()): string {
	return msToDay(nowMs);
}

export function isCheckinDue(input: {
	nowMs: number;
	checkin: DailyCheckin | null;
	dailyCheckinHour: number;
}): boolean {
	const today = msToDay(input.nowMs);
	const dueAt = dayAtLocalHourMs(today, input.dailyCheckinHour);
	if (input.nowMs < dueAt) return false;
	if (!input.checkin) return true;
	if (input.checkin.day !== today) return true;
	return input.checkin.completedAt === null;
}

export function isIterationReviewDue(input: {
	nowMs: number;
	appState: AppState;
	review: IterationReview | null;
}): boolean {
	const endAt = input.appState.nextIterationReviewAt;
	if (endAt === null) return false;
	if (input.nowMs < endAt) return false;
	return input.review?.completedAt === null;
}

export function getNextIterationEndAt(input: {
	iterationEndAt: number;
	iterationLengthWeeks: number;
}): number {
	return (
		input.iterationEndAt + input.iterationLengthWeeks * 7 * 24 * 60 * 60 * 1000
	);
}
