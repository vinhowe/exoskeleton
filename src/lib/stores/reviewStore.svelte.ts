import { dataLayer } from "$lib/dataLayer";
import type { AppState, DailyCheckin, IterationReview } from "$lib/types";
import {
	getTodayDayString,
	isCheckinDue,
	isIterationReviewDue,
} from "$lib/utils/reviewSchedule";

export function createReviewStore() {
	let nowMs = $state(Date.now());
	if (typeof window !== "undefined") {
		const updateNow = () => (nowMs = Date.now());
		updateNow();
		setInterval(updateNow, 1000);
	}

	let loading = $state(true);
	let appState = $state<AppState | null>(null);
	let todayCheckin = $state<DailyCheckin | null>(null);
	let currentIterationReview = $state<IterationReview | null>(null);

	const today = $derived.by(() => getTodayDayString(nowMs));
	const iterationEndAt = $derived(appState?.nextIterationReviewAt ?? null);

	const checkinDue = $derived.by(() => {
		if (!appState) return false;
		return isCheckinDue({
			nowMs,
			checkin: todayCheckin,
			dailyCheckinHour: appState.dailyCheckinHour,
		});
	});

	const iterationReviewDue = $derived.by(() => {
		if (!appState) return false;
		return isIterationReviewDue({
			nowMs,
			appState,
			review: currentIterationReview,
		});
	});

	async function loadData() {
		loading = true;
		await dataLayer.init();
		const as = await dataLayer.getAppState();
		appState = as;

		const [checkin, review] = await Promise.all([
			dataLayer.getDailyCheckin(today),
			as.nextIterationReviewAt === null
				? Promise.resolve(null)
				: dataLayer.getIterationReview(as.nextIterationReviewAt),
		]);
		todayCheckin = checkin;
		currentIterationReview = review;
		loading = false;
	}

	async function ensureTodayCheckin() {
		await dataLayer.getOrCreateDailyCheckin(today);
		await loadData();
	}

	async function ensureCurrentIterationReview() {
		if (!appState?.nextIterationReviewAt) return;
		await dataLayer.getOrCreateIterationReview(appState.nextIterationReviewAt);
		await loadData();
	}

	return {
		// state
		nowMs,
		loading,
		appState,
		today,
		iterationEndAt,
		todayCheckin,
		currentIterationReview,

		// derived
		checkinDue,
		iterationReviewDue,

		// actions
		loadData,
		ensureTodayCheckin,
		ensureCurrentIterationReview,
	};
}

export const reviewStore = createReviewStore();
