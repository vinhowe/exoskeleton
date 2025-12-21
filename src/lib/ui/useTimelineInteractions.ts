import type {
	createTimelineStore,
	SelectableItem,
} from "$lib/stores/timelineStore.svelte";
import {
	MINUTES_PER_SLOT,
	SLOT_HEIGHT_PX,
	TOTAL_HEIGHT_PX,
	dayEndMs,
	dayEndInclusiveMs,
	dayStartMs,
	clampToScheduleRange,
	msToDay,
	pixelsToMs,
	snapToSlot,
} from "$lib/utils/scheduleConfig";

type ClipboardMode = "copy" | "cut";
type ClipboardEntry =
	| {
			source: SelectableItem;
			position: DragPosition;
			type: "planned";
			payload: { taskId?: string; title?: string | null };
	  }
	| {
			source: SelectableItem;
			position: DragPosition;
			type: "efficiency";
			payload: { taskId: string | null; targetPercent: number };
	  }
	| {
			source: SelectableItem;
			position: DragPosition;
			type: "recorded";
			payload: { taskId?: string | null; name?: string | null };
	  }
	| {
			source: SelectableItem;
			position: DragPosition;
			type: "task";
			payload: { title: string; estimateMinutes: number | null };
	  };

// Module-level clipboard so copy → change period/window → paste still works
// even if the timeline component remounts.
let timelineClipboard: {
	mode: ClipboardMode;
	entries: ClipboardEntry[];
	anchorStart: number;
} | null = null;

export type Tool =
	| "select"
	| "split"
	| "planned"
	| "efficiency"
	| "recorded"
	| "task";

type Accessor<T> = {
	get: () => T;
	set: (value: T) => void;
};

export type SelectionBox = {
	startX: number;
	startY: number;
	endX: number;
	endY: number;
};

export type BlockCreation = {
	day: string;
	startY: number;
	endY: number;
};

export type DragPosition = {
	day: string;
	startAt: number;
	endAt: number;
};

export type ResizeState = {
	item: SelectableItem;
	edge: "top" | "bottom";
	initialTime: number;
	previewTime: number | null;
};

type InteractionState = {
	activeTool: Accessor<Tool>;
	isSelecting: Accessor<boolean>;
	selectionBox: Accessor<SelectionBox | null>;
	isCreatingBlock: Accessor<boolean>;
	blockCreation: Accessor<BlockCreation | null>;
	isDragging: Accessor<boolean>;
	draggedItems: Accessor<SelectableItem[]>;
	dragOffset: Accessor<{ x: number; y: number }>;
	dragDelta: Accessor<{ dayDelta: number; timeDeltaMs: number }>;
	initialPositions: Accessor<Map<string, DragPosition>>;
	dragIsCopy: Accessor<boolean>;
	cursorTarget: Accessor<{ day: string; startAt: number } | null>;
	hoverTarget: Accessor<{ day: string; ms: number } | null>;
	resizingItem: Accessor<ResizeState | null>;
	resizeStartY: Accessor<number>;
};

type InteractionRefs = {
	getTimelineRef: () => HTMLDivElement | undefined;
	getGridRef: () => HTMLDivElement | undefined;
};

type TimelineStore = ReturnType<typeof createTimelineStore>;

type InteractionDeps = {
	store: TimelineStore;
	refs: InteractionRefs;
	state: InteractionState;
	getSelectionPreview: () => SelectableItem[];
	getSimulatedNow: () => number;
};

export function normalizeBox(box: SelectionBox) {
	return {
		left: Math.min(box.startX, box.endX),
		right: Math.max(box.startX, box.endX),
		top: Math.min(box.startY, box.endY),
		bottom: Math.max(box.startY, box.endY),
	};
}

export function boxesOverlap(
	a: { left: number; right: number; top: number; bottom: number },
	b: typeof a
): boolean {
	return (
		a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
	);
}

export function createTimelineInteractions({
	store,
	refs,
	state,
	getSelectionPreview,
	getSimulatedNow,
}: InteractionDeps) {
	const baseSlotMs = MINUTES_PER_SLOT * 60 * 1000;
	const msPerPixel = baseSlotMs / SLOT_HEIGHT_PX;
	const DAY_MS = 24 * 60 * 60 * 1000;

	function setActiveTool(tool: Tool) {
		state.activeTool.set(tool);
	}

	function getSnapMinutes() {
		return store.snapMinutes;
	}

	function getSnapMs() {
		return getSnapMinutes() * 60 * 1000;
	}

	// Floor an absolute epoch ms timestamp to the previous snap boundary
	function floorMsToSnap(ms: number) {
		const snapMs = getSnapMs();
		return Math.floor(ms / snapMs) * snapMs;
	}

	// Snap a delta (can be negative) without "rounding up" to the next bucket.
	// For negative deltas we want to move toward 0 (e.g. -6m -> -5m at 5m snap),
	// not away from 0 (-6m -> -10m) which Math.floor would do.
	function snapDeltaMsToSnap(deltaMs: number) {
		const snapMs = getSnapMs();
		return Math.trunc(deltaMs / snapMs) * snapMs;
	}

	function deltaMsFromPixels(deltaY: number) {
		return deltaY * msPerPixel;
	}

	function snapPixels(pixels: number) {
		return snapToSlot(pixels, getSnapMinutes());
	}

	function clampPixelsToTimeline(pixels: number) {
		return Math.max(0, Math.min(pixels, TOTAL_HEIGHT_PX));
	}

	function isInPreview(item: SelectableItem): boolean {
		return getSelectionPreview().some(
			(s) => s.type === item.type && s.id === item.id
		);
	}

	function handleKeyDown(e: KeyboardEvent) {
		if (
			(e.target as HTMLElement).tagName === "INPUT" ||
			(e.target as HTMLElement).tagName === "TEXTAREA"
		) {
			return;
		}

		if (e.metaKey || e.ctrlKey) {
			const key = e.key.toLowerCase();
			if (key === "c") {
				handleCopy();
				e.preventDefault();
				return;
			}
			if (key === "x") {
				handleCut();
				e.preventDefault();
				return;
			}
			if (key === "v") {
				handlePaste();
				e.preventDefault();
				return;
			}
		}

		if (!e.ctrlKey && !e.metaKey) {
			switch (e.key.toLowerCase()) {
				case "v":
					setActiveTool("select");
					e.preventDefault();
					break;
				case "s":
					setActiveTool("split");
					e.preventDefault();
					break;
				case "p":
					setActiveTool("planned");
					e.preventDefault();
					break;
				case "e":
					setActiveTool("efficiency");
					e.preventDefault();
					break;
				case "r":
					setActiveTool("recorded");
					e.preventDefault();
					break;
				case "t":
					setActiveTool("task");
					e.preventDefault();
					break;
			}
		}

		if (e.key === "Delete" || e.key === "Backspace") {
			e.preventDefault();
			store.deleteSelection();
		}

		if (e.key === "Escape") {
			store.clearSelection();
		}
	}

	function handleTimelineMouseDown(e: MouseEvent) {
		if (e.button !== 0) return;
		const timelineRef = refs.getTimelineRef();
		const gridRef = refs.getGridRef();
		if (!timelineRef || !gridRef) return;

		const target = e.target as HTMLElement;
		if (target.closest("[data-block]")) return;

		e.preventDefault();

		const rect = timelineRef.getBoundingClientRect();
		const gridRect = gridRef.getBoundingClientRect();
		const x = e.clientX - gridRect.left;
		const y = e.clientY - rect.top + timelineRef.scrollTop;
		const activeTool = state.activeTool.get();

		if (activeTool === "select") {
			state.isSelecting.set(true);
			state.selectionBox.set({ startX: x, startY: y, endX: x, endY: y });
			if (!e.shiftKey) store.clearSelection();
			return;
		}

		if (
			activeTool === "planned" ||
			activeTool === "efficiency" ||
			activeTool === "recorded" ||
			activeTool === "task"
		) {
			const dayIndex = Math.floor((x / gridRect.width) * store.viewDays.length);
			const day = store.viewDays[dayIndex];
			if (day) {
				state.isCreatingBlock.set(true);
				const snappedY = clampPixelsToTimeline(snapPixels(y));
				state.blockCreation.set({ day, startY: snappedY, endY: snappedY });
			}
		}
	}

	function handleTimelineMouseMove(e: MouseEvent) {
		const timelineRef = refs.getTimelineRef();
		const gridRef = refs.getGridRef();
		if (!timelineRef || !gridRef) return;

		const rect = timelineRef.getBoundingClientRect();
		const gridRect = gridRef.getBoundingClientRect();
		const x = e.clientX - gridRect.left;
		const y = e.clientY - rect.top + timelineRef.scrollTop;

		const dayIndex = Math.floor((x / gridRect.width) * store.viewDays.length);
		const day = store.viewDays[dayIndex];
		if (day) {
			const snappedY = snapPixels(y);
			const startAt = clampToScheduleRange(pixelsToMs(snappedY, day), day);
			state.cursorTarget.set({ day, startAt });
			// Unsnapped-ish hover time (minute precision) for hover cursor UI.
			state.hoverTarget.set({
				day,
				ms: clampToScheduleRange(pixelsToMs(y, day), day),
			});
		} else {
			state.cursorTarget.set(null);
			state.hoverTarget.set(null);
		}

		if (state.isSelecting.get() && state.selectionBox.get()) {
			const box = state.selectionBox.get()!;
			state.selectionBox.set({ ...box, endX: x, endY: y });
		}

		if (state.isCreatingBlock.get() && state.blockCreation.get()) {
			const current = state.blockCreation.get()!;
			state.blockCreation.set({
				...current,
				endY: clampPixelsToTimeline(snapPixels(y)),
			});
		}

		const resizingItem = state.resizingItem.get();
		if (resizingItem) {
			const deltaY = e.clientY - state.resizeStartY.get();
			const deltaMs = deltaMsFromPixels(deltaY);
			const block =
				resizingItem.item.type === "planned"
					? store.plannedBlocks.find((b) => b.id === resizingItem.item.id)
					: resizingItem.item.type === "efficiency"
					? store.efficiencyBlocks.find((b) => b.id === resizingItem.item.id)
					: resizingItem.item.type === "recorded"
					? store.timeBlocks.find((b) => b.id === resizingItem.item.id)
					: store.taskBlocks.find((b) => b.id === resizingItem.item.id);
			if (block) {
				const blockDay =
					resizingItem.item.type === "recorded"
						? msToDay(block.startAt)
						: (block as { day: string }).day;
				const originalStart = clampToScheduleRange(block.startAt, blockDay);
				const originalEnd =
					resizingItem.item.type === "recorded"
						? block.endAt ?? getSimulatedNow()
						: block.endAt;
				if (originalEnd == null) return;
				const originalEndClamped = clampToScheduleRange(originalEnd, blockDay);
				const snapped = floorMsToSnap(resizingItem.initialTime + deltaMs);
				const minDelta = getSnapMs();
				let previewTime = snapped;
				if (resizingItem.edge === "top") {
					previewTime = Math.min(previewTime, originalEndClamped - minDelta);
				} else {
					previewTime = Math.max(previewTime, originalStart + minDelta);
				}
				// Clamp preview to schedule bounds (including 24:00 -> 23:59 special-case).
				const lowerBound =
					resizingItem.edge === "top"
						? dayStartMs(blockDay)
						: originalStart + minDelta;
				const upperBound =
					resizingItem.edge === "top"
						? originalEndClamped - minDelta
						: dayEndInclusiveMs(blockDay);
				previewTime = Math.max(lowerBound, Math.min(previewTime, upperBound));
				state.resizingItem.set({ ...resizingItem, previewTime });
			}
		}

		if (state.isDragging.get() && state.draggedItems.get().length > 0) {
			const deltaX = e.clientX - state.dragOffset.get().x;
			const deltaY = e.clientY - state.dragOffset.get().y;
			const colWidth = gridRect.width / store.viewDays.length;
			const dayDelta = Math.round(deltaX / colWidth);
			const timeDeltaMs = snapDeltaMsToSnap(deltaMsFromPixels(deltaY));

			let canMove = true;
			for (const item of state.draggedItems.get()) {
				const initial = state.initialPositions.get().get(item.id);
				if (!initial) continue;
				const currentDayIndex = store.viewDays.indexOf(initial.day);
				const newDayIndex = currentDayIndex + dayDelta;
				if (newDayIndex < 0 || newDayIndex >= store.viewDays.length) {
					canMove = false;
					break;
				}
				const newDay = store.viewDays[newDayIndex];
				const dayOffsetMs = dayStartMs(newDay) - dayStartMs(initial.day);
				const newStartAt = initial.startAt + dayOffsetMs + timeDeltaMs;
				const newEndAt = initial.endAt + dayOffsetMs + timeDeltaMs;
				if (
					newStartAt < dayStartMs(newDay) ||
					newEndAt > dayEndInclusiveMs(newDay)
				) {
					canMove = false;
					break;
				}
			}

			if (canMove) state.dragDelta.set({ dayDelta, timeDeltaMs });
		}
	}

	async function handleTimelineMouseUp(_e: MouseEvent) {
		if (state.isSelecting.get() && state.selectionBox.get()) {
			store.setSelection([...store.selection, ...getSelectionPreview()]);
			state.isSelecting.set(false);
			state.selectionBox.set(null);
		}

		if (
			state.isCreatingBlock.get() &&
			state.blockCreation.get() &&
			refs.getTimelineRef()
		) {
			const { day, startY, endY } = state.blockCreation.get()!;
			const minY = Math.min(startY, endY);
			const maxY = Math.max(startY, endY);
			const distance = maxY - minY;

			const CLICK_THRESHOLD = 10;
			const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;

			let startAt: number, endAt: number;
			const isClick = distance < CLICK_THRESHOLD;
			if (isClick) {
				startAt = clampToScheduleRange(pixelsToMs(snapPixels(minY), day), day);
				endAt = clampToScheduleRange(startAt + FIFTEEN_MINUTES_MS, day);
			} else {
				startAt = clampToScheduleRange(pixelsToMs(snapPixels(minY), day), day);
				endAt = clampToScheduleRange(pixelsToMs(snapPixels(maxY), day), day);
			}

			if (endAt > startAt) {
				const activeTool = state.activeTool.get();
				const singleSelection =
					store.selection.length === 1 ? store.selection[0] : null;
				let singleSelectedTaskId: string | null = null;
				let singleSelectedTargetPercent: number | null = null;
				if (singleSelection?.type === "task") {
					singleSelectedTaskId = singleSelection.id;
				} else if (singleSelection?.type === "planned") {
					const block = store.plannedBlocks.find(
						(b) => b.id === singleSelection.id
					);
					singleSelectedTaskId = block?.taskId ?? null;
				} else if (singleSelection?.type === "efficiency") {
					const block = store.efficiencyBlocks.find(
						(b) => b.id === singleSelection.id
					);
					singleSelectedTaskId = block?.taskId ?? null;
					singleSelectedTargetPercent = block?.targetPercent ?? null;
				} else if (singleSelection?.type === "recorded") {
					const block = store.timeBlocks.find(
						(b) => b.id === singleSelection.id
					);
					singleSelectedTaskId = block?.taskId ?? null;
				}

				if (activeTool === "planned") {
					const id = await store.createPlannedBlock(day, startAt, endAt, {
						taskId: singleSelectedTaskId ?? undefined,
					});
					store.setSelection([{ type: "planned", id }]);
				} else if (activeTool === "efficiency") {
					const id = await store.createEfficiencyBlock(day, startAt, endAt, {
						taskId: singleSelectedTaskId ?? null,
						targetPercent: singleSelectedTargetPercent ?? undefined,
					});
					store.setSelection([{ type: "efficiency", id }]);
				} else if (activeTool === "recorded") {
					const id = await store.createRecordedBlock(
						day,
						startAt,
						endAt,
						singleSelectedTaskId ?? undefined
					);
					store.setSelection([{ type: "recorded", id }]);
				} else if (activeTool === "task") {
					const durationMinutes = Math.max(
						Math.round((endAt - startAt) / 60000),
						1
					);
					// Task tool always creates a NEW task (click or drag), even if a task is selected.
					// This avoids accidentally "moving" an existing task when you just want to place one.
					const hadSelectedTask = store.selection.some(
						(s) => s.type === "task"
					);
					const taskId = await store.createTask(undefined, {
						dueDay: day,
						dueTime: endAt,
						estimateMinutes: durationMinutes,
					});
					// If the user already has a task selected, preserve their selection.
					if (taskId && !hadSelectedTask) {
						store.setSelection([{ type: "task", id: taskId }]);
					}
				}
			}

			state.isCreatingBlock.set(false);
			state.blockCreation.set(null);
		}

		if (state.isDragging.get() && state.draggedItems.get().length > 0) {
			const currentDragged = [...state.draggedItems.get()];
			const currentDelta = { ...state.dragDelta.get() };
			const currentInitials = new Map(state.initialPositions.get());
			const isCopyDrag = state.dragIsCopy.get();
			const hasDelta =
				currentDelta.dayDelta !== 0 || currentDelta.timeDeltaMs !== 0;

			state.isDragging.set(false);
			state.draggedItems.set([]);
			state.dragDelta.set({ dayDelta: 0, timeDeltaMs: 0 });
			state.initialPositions.set(new Map());
			state.dragIsCopy.set(false);

			if (isCopyDrag && hasDelta) {
				const duplicated = await duplicateItems(
					currentDragged,
					currentDelta,
					currentInitials
				);
				if (duplicated.length) {
					store.setSelection(duplicated);
				}
			} else if (hasDelta) {
				const updates: Promise<void>[] = [];

				for (const item of currentDragged) {
					const initial = currentInitials.get(item.id);
					if (!initial) continue;
					const newDayIndex =
						store.viewDays.indexOf(initial.day) + currentDelta.dayDelta;
					const newDay = store.viewDays[newDayIndex];
					if (!newDay) continue;
					const dayOffsetMs = dayStartMs(newDay) - dayStartMs(initial.day);
					const newStartAt =
						initial.startAt + dayOffsetMs + currentDelta.timeDeltaMs;
					const newEndAt =
						initial.endAt + dayOffsetMs + currentDelta.timeDeltaMs;

					if (item.type === "planned") {
						updates.push(
							store.updatePlannedBlock(item.id, {
								day: newDay,
								startAt: newStartAt,
								endAt: newEndAt,
							})
						);
					} else if (item.type === "efficiency") {
						updates.push(
							store.updateEfficiencyBlock(item.id, {
								day: newDay,
								startAt: newStartAt,
								endAt: newEndAt,
							})
						);
					} else if (item.type === "recorded") {
						const block = store.timeBlocks.find((b) => b.id === item.id);
						if (block?.endAt !== null) {
							updates.push(
								store.updateRecordedBlock(item.id, {
									startAt: newStartAt,
									endAt: newEndAt,
								})
							);
						}
					} else if (item.type === "task") {
						const block = store.taskBlocks.find((b) => b.id === item.id);
						if (block) {
							const durationMinutes = Math.max(
								Math.round((newEndAt - newStartAt) / 60000),
								1
							);
							updates.push(
								store.updateTask(block.id, {
									dueDay: newDay,
									dueTime: newEndAt,
								})
							);
							updates.push(store.addTaskEstimate(block.id, durationMinutes));
						}
					}
				}

				if (updates.length) {
					await Promise.all(updates);
				}
			}
		}

		const resizingItem = state.resizingItem.get();
		if (resizingItem) {
			const baseApplyTime =
				resizingItem.previewTime ?? floorMsToSnap(resizingItem.initialTime);

			if (resizingItem.item.type === "planned") {
				const block = store.plannedBlocks.find(
					(b) => b.id === resizingItem.item.id
				);
				if (block) {
					const applyTime = clampToScheduleRange(baseApplyTime, block.day);
					if (resizingItem.edge === "top") {
						await store.updatePlannedBlock(block.id, { startAt: applyTime });
					} else {
						await store.updatePlannedBlock(block.id, { endAt: applyTime });
					}
				}
			} else if (resizingItem.item.type === "efficiency") {
				const block = store.efficiencyBlocks.find(
					(b) => b.id === resizingItem.item.id
				);
				if (block) {
					const applyTime = clampToScheduleRange(baseApplyTime, block.day);
					if (resizingItem.edge === "top") {
						await store.updateEfficiencyBlock(block.id, { startAt: applyTime });
					} else {
						await store.updateEfficiencyBlock(block.id, { endAt: applyTime });
					}
				}
			} else if (resizingItem.item.type === "recorded") {
				const block = store.timeBlocks.find(
					(b) => b.id === resizingItem.item.id
				);
				if (block && block.endAt !== null) {
					const day = msToDay(block.startAt);
					const applyTime = clampToScheduleRange(baseApplyTime, day);
					if (resizingItem.edge === "top") {
						await store.updateRecordedBlock(block.id, { startAt: applyTime });
					} else {
						await store.updateRecordedBlock(block.id, { endAt: applyTime });
					}
				}
			} else if (resizingItem.item.type === "task") {
				const block = store.taskBlocks.find(
					(b) => b.id === resizingItem.item.id
				);
				if (block) {
					const applyTime = clampToScheduleRange(baseApplyTime, block.day);
					if (resizingItem.edge === "top") {
						// Adjust estimate (which changes the derived start), keeping dueTime fixed.
						const durationMinutes = Math.max(
							Math.round((block.endAt - applyTime) / 60000),
							1
						);
						await store.addTaskEstimate(block.id, durationMinutes);
					} else {
						// Bottom resize moves dueTime AND adjusts estimate so duration matches dragged size.
						const durationMinutes = Math.max(
							Math.round((applyTime - block.startAt) / 60000),
							1
						);
						await store.updateTask(block.id, {
							dueDay: block.day,
							dueTime: applyTime,
						});
						await store.addTaskEstimate(block.id, durationMinutes);
					}
				}
			}
			state.resizingItem.set(null);
		}
	}

	async function handleBlockClick(e: MouseEvent, item: SelectableItem) {
		e.stopPropagation();
		const activeTool = state.activeTool.get();

		// Split (cut) tool: cut the clicked block at the (floored) cursor time.
		if (activeTool === "split") {
			const timelineRef = refs.getTimelineRef();
			if (!timelineRef) return;
			const pos = getBlockPosition(item);
			if (!pos) return;

			const rect = timelineRef.getBoundingClientRect();
			const y = e.clientY - rect.top + timelineRef.scrollTop;
			const cutAt = clampToScheduleRange(
				pixelsToMs(snapPixels(y), pos.day),
				pos.day
			);

			// Only split if the cut point is strictly inside the block.
			if (cutAt <= pos.startAt || cutAt >= pos.endAt) return;

			// Only planned/efficiency/recorded blocks are splittable.
			if (
				item.type === "planned" ||
				item.type === "efficiency" ||
				item.type === "recorded"
			) {
				await store.splitItem(item, cutAt);
			}
			e.preventDefault();
			return;
		}

		setActiveTool("select");
		if (e.metaKey || e.ctrlKey) {
			const itemsToDuplicate =
				store.isSelected(item) && store.selection.length > 1
					? [...store.selection]
					: [item];
			const created = await duplicateItems(itemsToDuplicate);
			if (created.length) {
				store.setSelection(created);
			}
		} else if (e.shiftKey) {
			store.selectItem(item, true);
		} else {
			store.selectItem(item, false);
		}
	}

	function handleBlockMouseDown(e: MouseEvent, item: SelectableItem) {
		if (e.button !== 0) return;
		e.stopPropagation();
		e.preventDefault();

		// Split tool uses click to perform the cut; don't initiate drag/select.
		if (state.activeTool.get() === "split") {
			return;
		}

		setActiveTool("select");
		state.dragIsCopy.set(e.metaKey || e.ctrlKey);

		if (!store.isSelected(item)) {
			if (e.shiftKey) store.selectItem(item, true);
			else store.setSelection([item]);
		}

		if (item.type === "recorded") {
			const block = store.timeBlocks.find((b) => b.id === item.id);
			// Prevent dragging ongoing recordings that have no end time.
			if (block?.endAt === null) return;
		}

		state.isDragging.set(true);
		state.draggedItems.set([...store.selection]);
		state.dragOffset.set({ x: e.clientX, y: e.clientY });
		state.dragDelta.set({ dayDelta: 0, timeDeltaMs: 0 });

		const positions = new Map<string, DragPosition>();
		for (const sel of store.selection) {
			if (sel.type === "planned") {
				const block = store.plannedBlocks.find((b) => b.id === sel.id);
				if (block)
					positions.set(sel.id, {
						day: block.day,
						startAt: block.startAt,
						endAt: block.endAt,
					});
			} else if (sel.type === "efficiency") {
				const block = store.efficiencyBlocks.find((b) => b.id === sel.id);
				if (block)
					positions.set(sel.id, {
						day: block.day,
						startAt: block.startAt,
						endAt: block.endAt,
					});
			} else if (sel.type === "task") {
				const block = store.taskBlocks.find((b) => b.id === sel.id);
				if (block)
					positions.set(sel.id, {
						day: block.day,
						startAt: block.startAt,
						endAt: block.endAt,
					});
			} else if (sel.type === "recorded") {
				const block = store.timeBlocks.find((b) => b.id === sel.id);
				if (block) {
					const day = msToDay(block.startAt);
					const effectiveEnd =
						block.endAt ?? Math.min(getSimulatedNow(), dayEndInclusiveMs(day));
					positions.set(sel.id, {
						day,
						startAt: clampToScheduleRange(block.startAt, day),
						endAt: clampToScheduleRange(effectiveEnd, day),
					});
				}
			}
		}
		state.initialPositions.set(positions);
	}

	function handleResizeStart(
		e: MouseEvent,
		item: SelectableItem,
		edge: "top" | "bottom"
	) {
		e.stopPropagation();
		e.preventDefault();

		let initialTime = 0;
		if (item.type === "planned") {
			const block = store.plannedBlocks.find((b) => b.id === item.id);
			initialTime = edge === "top" ? block?.startAt ?? 0 : block?.endAt ?? 0;
		} else if (item.type === "efficiency") {
			const block = store.efficiencyBlocks.find((b) => b.id === item.id);
			initialTime = edge === "top" ? block?.startAt ?? 0 : block?.endAt ?? 0;
		} else if (item.type === "recorded") {
			const block = store.timeBlocks.find((b) => b.id === item.id);
			if (!block || block.endAt === null) return;
			initialTime = edge === "top" ? block.startAt : block.endAt;
		} else if (item.type === "task") {
			const block = store.taskBlocks.find((b) => b.id === item.id);
			if (!block) return;
			initialTime = edge === "top" ? block.startAt : block.endAt;
		}

		state.resizingItem.set({ item, edge, initialTime, previewTime: null });
		state.resizeStartY.set(e.clientY);
	}

	function snapshotSelectionToClipboardEntries(
		items: SelectableItem[]
	): ClipboardEntry[] {
		const entries: ClipboardEntry[] = [];
		const now = getSimulatedNow();

		for (const sel of items) {
			const pos = getBlockPosition(sel);
			if (!pos) continue;

			if (sel.type === "planned") {
				const block = store.plannedBlocks.find((b) => b.id === sel.id);
				if (!block) continue;
				entries.push({
					source: sel,
					type: "planned",
					position: pos,
					payload: {
						taskId: block.taskId ?? undefined,
						title: block.title ?? null,
					},
				});
			} else if (sel.type === "efficiency") {
				const block = store.efficiencyBlocks.find((b) => b.id === sel.id);
				if (!block) continue;
				entries.push({
					source: sel,
					type: "efficiency",
					position: pos,
					payload: {
						taskId: block.taskId ?? null,
						targetPercent: block.targetPercent,
					},
				});
			} else if (sel.type === "recorded") {
				const block = store.timeBlocks.find((b) => b.id === sel.id);
				if (!block) continue;
				// Support copying ongoing recordings by snapshotting an effective end.
				const day = msToDay(block.startAt);
				const effectiveEnd =
					block.endAt ?? Math.min(now, dayEndInclusiveMs(day));
				entries.push({
					source: sel,
					type: "recorded",
					position: {
						day,
						startAt: clampToScheduleRange(block.startAt, day),
						endAt: clampToScheduleRange(effectiveEnd, day),
					},
					payload: {
						taskId: block.taskId ?? null,
						name: block.name ?? null,
					},
				});
			} else if (sel.type === "task") {
				const block = store.taskBlocks.find((b) => b.id === sel.id);
				const task = store.tasks.find((t) => t.id === sel.id);
				if (!block || !task) continue;
				const durationMinutes = Math.max(
					Math.round((pos.endAt - pos.startAt) / 60000),
					1
				);
				const estimateMinutes =
					task.latestEstimateMinutes ?? durationMinutes ?? null;
				entries.push({
					source: sel,
					type: "task",
					position: pos,
					payload: { title: task.title, estimateMinutes },
				});
			}
		}

		return entries;
	}

	function setClipboardFromSelection(mode: ClipboardMode) {
		if (store.selection.length === 0) return;
		const entries = snapshotSelectionToClipboardEntries(store.selection);
		if (entries.length === 0) return;

		let anchorStart = Number.POSITIVE_INFINITY;
		for (const e of entries) {
			anchorStart = Math.min(anchorStart, e.position.startAt);
		}
		if (!Number.isFinite(anchorStart)) return;

		timelineClipboard = {
			mode,
			entries,
			anchorStart,
		};
	}

	function handleCopy() {
		setClipboardFromSelection("copy");
	}

	function handleCut() {
		setClipboardFromSelection("cut");
	}

	async function handlePaste() {
		if (!timelineClipboard) return;

		const target =
			state.cursorTarget.get() ??
			(store.viewDays[0]
				? {
						day: store.viewDays[0],
						startAt: dayStartMs(store.viewDays[0]),
				  }
				: null);
		if (!target) return;

		const originDay = msToDay(timelineClipboard.anchorStart);
		const originDayStart = dayStartMs(originDay);
		const targetDayStart = dayStartMs(target.day);
		const dayDelta = Math.round((targetDayStart - originDayStart) / DAY_MS);
		const timeDeltaMs =
			target.startAt - timelineClipboard.anchorStart - dayDelta * DAY_MS;

		const { created, movedSources } = await duplicateClipboardEntries(
			timelineClipboard.entries,
			{ dayDelta, timeDeltaMs }
		);

		if (!created.length) return;

		// If this is a "cut" paste, delete only the sources that actually moved.
		if (timelineClipboard.mode === "cut" && movedSources.length) {
			for (const entry of movedSources) {
				const src = entry.source;
				if (src.type === "planned") await store.deletePlannedBlock(src.id);
				else if (src.type === "efficiency")
					await store.deleteEfficiencyBlock(src.id);
				else if (src.type === "recorded")
					await store.deleteRecordedBlock(src.id);
				else if (src.type === "task") await store.deleteTask(src.id);
			}
			// After a successful cut-paste, keep the clipboard but convert it to copy semantics
			// (mirrors native behavior: you can paste again, but the originals are already gone).
			timelineClipboard = { ...timelineClipboard, mode: "copy" };
		}

		store.setSelection(created);
	}

	function applyDeltaToPosition(
		position: { day: string; startAt: number; endAt: number },
		delta?: { dayDelta: number; timeDeltaMs: number }
	) {
		const dayDelta = delta?.dayDelta ?? 0;
		const timeDeltaMs = delta?.timeDeltaMs ?? 0;
		if (dayDelta === 0 && timeDeltaMs === 0) return position;

		const baseDayStart = dayStartMs(position.day);
		const targetDayStart = baseDayStart + dayDelta * DAY_MS;
		const targetDay = msToDay(targetDayStart);
		const dayOffsetMs = targetDayStart - baseDayStart;

		return {
			day: targetDay,
			startAt: position.startAt + dayOffsetMs + timeDeltaMs,
			endAt: position.endAt + dayOffsetMs + timeDeltaMs,
		};
	}

	async function duplicateItems(
		items: SelectableItem[],
		delta: { dayDelta: number; timeDeltaMs: number } = {
			dayDelta: 0,
			timeDeltaMs: 0,
		},
		basePositions?: Map<string, DragPosition>
	): Promise<SelectableItem[]> {
		const created: SelectableItem[] = [];
		const positions = basePositions ?? new Map<string, DragPosition>();

		for (const item of items) {
			const basePosition = positions.get(item.id) ?? getBlockPosition(item);
			if (!basePosition) continue;
			const target = applyDeltaToPosition(basePosition, delta);
			const dayStart = dayStartMs(target.day);
			const dayEnd = dayEndInclusiveMs(target.day);
			if (target.startAt < dayStart || target.endAt > dayEnd) continue;

			if (item.type === "planned") {
				const block = store.plannedBlocks.find((b) => b.id === item.id);
				if (!block) continue;
				const newId = await store.createPlannedBlock(
					target.day,
					target.startAt,
					target.endAt,
					{ taskId: block.taskId ?? undefined, title: block.title ?? null }
				);
				created.push({ type: "planned", id: newId });
			} else if (item.type === "efficiency") {
				const block = store.efficiencyBlocks.find((b) => b.id === item.id);
				if (!block) continue;
				const newId = await store.createEfficiencyBlock(
					target.day,
					target.startAt,
					target.endAt,
					{
						taskId: block.taskId ?? null,
						targetPercent: block.targetPercent,
					}
				);
				created.push({ type: "efficiency", id: newId });
			} else if (item.type === "recorded") {
				const block = store.timeBlocks.find((b) => b.id === item.id);
				if (!block) continue;
				const newId = await store.createPlannedBlock(
					target.day,
					target.startAt,
					target.endAt,
					{ taskId: block.taskId ?? undefined }
				);
				created.push({ type: "planned", id: newId });
			} else if (item.type === "task") {
				const block = store.taskBlocks.find((b) => b.id === item.id);
				const task = store.tasks.find((t) => t.id === item.id);
				if (!block || !task) continue;

				const durationMinutes = Math.max(
					Math.round((target.endAt - target.startAt) / 60000),
					1
				);
				const estimateMinutes = task.latestEstimateMinutes ?? durationMinutes;

				const newId = await store.createTask(task.title, {
					dueDay: target.day,
					dueTime: target.endAt,
					estimateMinutes,
				});
				created.push({ type: "task", id: newId });
			}
		}

		return created;
	}

	async function duplicateClipboardEntries(
		entries: ClipboardEntry[],
		delta: { dayDelta: number; timeDeltaMs: number } = {
			dayDelta: 0,
			timeDeltaMs: 0,
		}
	): Promise<{ created: SelectableItem[]; movedSources: ClipboardEntry[] }> {
		const created: SelectableItem[] = [];
		const movedSources: ClipboardEntry[] = [];

		for (const entry of entries) {
			const basePosition = entry.position;
			const target = applyDeltaToPosition(basePosition, delta);
			const dayStart = dayStartMs(target.day);
			const dayEnd = dayEndInclusiveMs(target.day);
			if (target.startAt < dayStart || target.endAt > dayEnd) continue;

			if (entry.type === "planned") {
				const newId = await store.createPlannedBlock(
					target.day,
					target.startAt,
					target.endAt,
					{
						taskId: entry.payload.taskId ?? undefined,
						title: entry.payload.title ?? null,
					}
				);
				created.push({ type: "planned", id: newId });
				movedSources.push(entry);
			} else if (entry.type === "efficiency") {
				const newId = await store.createEfficiencyBlock(
					target.day,
					target.startAt,
					target.endAt,
					{
						taskId: entry.payload.taskId ?? null,
						targetPercent: entry.payload.targetPercent,
					}
				);
				created.push({ type: "efficiency", id: newId });
				movedSources.push(entry);
			} else if (entry.type === "recorded") {
				// Match existing behavior: pasting a recorded block creates a planned block.
				const newId = await store.createPlannedBlock(
					target.day,
					target.startAt,
					target.endAt,
					{ taskId: entry.payload.taskId ?? undefined }
				);
				created.push({ type: "planned", id: newId });
				movedSources.push(entry);
			} else if (entry.type === "task") {
				const durationMinutes = Math.max(
					Math.round((target.endAt - target.startAt) / 60000),
					1
				);
				const estimateMinutes =
					entry.payload.estimateMinutes ?? durationMinutes ?? null;
				const newId = await store.createTask(entry.payload.title, {
					dueDay: target.day,
					dueTime: target.endAt,
					estimateMinutes,
				});
				created.push({ type: "task", id: newId });
				movedSources.push(entry);
			}
		}

		return { created, movedSources };
	}

	async function duplicateItem(
		item: SelectableItem,
		delta?: { dayDelta: number; timeDeltaMs: number },
		basePositions?: Map<string, DragPosition>
	) {
		const [single] = await duplicateItems(
			[item],
			delta ?? { dayDelta: 0, timeDeltaMs: 0 },
			basePositions
		);
		return single;
	}

	function getBlockPosition(
		item: SelectableItem
	): { day: string; startAt: number; endAt: number } | null {
		const resizingItem = state.resizingItem.get();
		if (
			resizingItem &&
			resizingItem.previewTime !== null &&
			resizingItem.item.type === item.type &&
			resizingItem.item.id === item.id
		) {
			const previewTime = resizingItem.previewTime;
			if (item.type === "planned") {
				const block = store.plannedBlocks.find((b) => b.id === item.id);
				if (block) {
					const startAt =
						resizingItem.edge === "top" ? previewTime : block.startAt;
					const endAt =
						resizingItem.edge === "bottom" ? previewTime : block.endAt;
					return { day: block.day, startAt, endAt };
				}
			} else if (item.type === "efficiency") {
				const block = store.efficiencyBlocks.find((b) => b.id === item.id);
				if (block) {
					const startAt =
						resizingItem.edge === "top" ? previewTime : block.startAt;
					const endAt =
						resizingItem.edge === "bottom" ? previewTime : block.endAt;
					return { day: block.day, startAt, endAt };
				}
			} else if (item.type === "recorded") {
				const block = store.timeBlocks.find((b) => b.id === item.id);
				if (block) {
					const baseEnd = block.endAt ?? getSimulatedNow();
					const startAt =
						resizingItem.edge === "top" ? previewTime : block.startAt;
					const endAt = resizingItem.edge === "bottom" ? previewTime : baseEnd;
					const day = msToDay(startAt);
					return {
						day,
						startAt: clampToScheduleRange(startAt, day),
						endAt: clampToScheduleRange(endAt, day),
					};
				}
			} else if (item.type === "task") {
				const block = store.taskBlocks.find((b) => b.id === item.id);
				if (block) {
					const startAt =
						resizingItem.edge === "top" ? previewTime : block.startAt;
					const endAt =
						resizingItem.edge === "bottom" ? previewTime : block.endAt;
					return { day: block.day, startAt, endAt };
				}
			}
		}

		const initial = state.initialPositions.get().get(item.id);
		if (state.isDragging.get() && initial && store.isSelected(item)) {
			const newDayIndex =
				store.viewDays.indexOf(initial.day) + state.dragDelta.get().dayDelta;
			const newDay = store.viewDays[newDayIndex] ?? initial.day;
			const dayOffsetMs = dayStartMs(newDay) - dayStartMs(initial.day);
			return {
				day: newDay,
				startAt:
					initial.startAt + dayOffsetMs + state.dragDelta.get().timeDeltaMs,
				endAt: initial.endAt + dayOffsetMs + state.dragDelta.get().timeDeltaMs,
			};
		}
		if (item.type === "planned") {
			const block = store.plannedBlocks.find((b) => b.id === item.id);
			return block
				? { day: block.day, startAt: block.startAt, endAt: block.endAt }
				: null;
		}
		if (item.type === "efficiency") {
			const block = store.efficiencyBlocks.find((b) => b.id === item.id);
			return block
				? { day: block.day, startAt: block.startAt, endAt: block.endAt }
				: null;
		}
		if (item.type === "recorded") {
			const block = store.timeBlocks.find((b) => b.id === item.id);
			if (!block) return null;
			const day = msToDay(block.startAt);
			return {
				day,
				startAt: clampToScheduleRange(block.startAt, day),
				endAt: clampToScheduleRange(block.endAt ?? getSimulatedNow(), day),
			};
		}
		if (item.type === "task") {
			const block = store.taskBlocks.find((b) => b.id === item.id);
			return block
				? {
						day: block.day,
						startAt: block.startAt,
						endAt: block.endAt,
				  }
				: null;
		}
		return null;
	}

	return {
		handleKeyDown,
		handleTimelineMouseDown,
		handleTimelineMouseMove,
		handleTimelineMouseUp,
		handleBlockClick,
		handleBlockMouseDown,
		handleResizeStart,
		duplicateItem,
		isInPreview,
		getBlockPosition,
		normalizeBox,
		boxesOverlap,
	};
}
