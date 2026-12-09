import { dateFromZonedFields, zonedDateFields } from "@/lib/time/utils";
import { bookingBlockAppliesOnDate } from "./blocks-utils";
import { timeToMinutes } from "./utils";
import type {
	BookingBlock,
	BookingBusyInterval,
	BookingDateOverride,
	BookingEventRecord,
	BookingRules,
	BookingSlot,
	BookingTimeRange,
} from "./types";

export const DEFAULT_BOOKING_RULES: BookingRules = {
	bufferBeforeMinutes: 0,
	bufferAfterMinutes: 0,
	minNoticeMinutes: 60,
	maxDaysAhead: 14,
	maxPerDay: null,
	availabilityMode: "weekly",
};

const DAY_MS = 86_400_000;

function boundedInteger(value: unknown, fallback: number, min: number, max: number): number {
	return Number.isInteger(value) && (value as number) >= min && (value as number) <= max ? (value as number) : fallback;
}

export function normalizeBookingRules(value?: Partial<BookingRules> | null): BookingRules {
	const maxPerDay = Number.isInteger(value?.maxPerDay) && (value?.maxPerDay as number) > 0 ? (value?.maxPerDay as number) : null;
	return {
		bufferBeforeMinutes: boundedInteger(value?.bufferBeforeMinutes, 0, 0, 240),
		bufferAfterMinutes: boundedInteger(value?.bufferAfterMinutes, 0, 0, 240),
		minNoticeMinutes: boundedInteger(value?.minNoticeMinutes, 60, 0, 10080),
		maxDaysAhead: boundedInteger(value?.maxDaysAhead, 14, 1, 365),
		maxPerDay,
		availabilityMode: value?.availabilityMode === "explicit" ? "explicit" : "weekly",
	};
}

function addDays(date: string, days: number): string {
	const value = new Date(`${date}T00:00:00Z`);
	value.setUTCDate(value.getUTCDate() + days);
	return value.toISOString().slice(0, 10);
}

function localDateOf(value: Date, timeZone: string): string {
	return zonedDateFields(value, timeZone).toISOString().slice(0, 10);
}

function formatTime(minutes: number): string {
	return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

function slotFor(event: BookingEventRecord, localDate: string, time: string): { startsAt: Date; endsAt: Date } | null {
	const wall = new Date(`${localDate}T${time}:00Z`);
	if (Number.isNaN(wall.getTime()) || wall.toISOString().slice(0, 10) !== localDate) return null;
	const startsAt = dateFromZonedFields(wall, event.timeZone);
	if (zonedDateFields(startsAt, event.timeZone).toISOString().slice(0, 16) !== `${localDate}T${time}`) return null;
	return { startsAt, endsAt: new Date(startsAt.getTime() + event.durationMinutes * 60_000) };
}

/** The ranges an event uses on a date, or null when it is closed. A date override replaces the weekly schedule. */
function rangesForDay(event: BookingEventRecord, rules: BookingRules, override: BookingDateOverride | undefined, weekday: number): BookingTimeRange[] | null {
	if (rules.availabilityMode === "explicit") return override ? override.timeRanges : null;
	if (override) return override.timeRanges;
	if (!event.weekdays.includes(weekday)) return null;
	return event.weekdayRanges?.[weekday] ?? event.timeRanges;
}

function blockInterval(block: BookingBlock, date: string): { start: Date; end: Date } | null {
	if (!bookingBlockAppliesOnDate(block, date)) return null;
	if (block.allDay) {
		const start = dateFromZonedFields(new Date(`${date}T00:00:00Z`), block.timeZone);
		const end = dateFromZonedFields(new Date(`${addDays(date, 1)}T00:00:00Z`), block.timeZone);
		return { start, end };
	}
	if (!block.startTime || !block.endTime) return null;
	const start = dateFromZonedFields(new Date(`${date}T${block.startTime}:00Z`), block.timeZone);
	const end = dateFromZonedFields(new Date(`${date}T${block.endTime}:00Z`), block.timeZone);
	return end > start ? { start, end } : null;
}

/**
 * Whether a host's block overlaps [start, end). Candidate dates are taken in the block's own time zone, so a block in
 * America/Bogota still hits the right slots on an event in Europe/Berlin.
 */
export function blockConflicts(blocks: BookingBlock[], start: Date, end: Date): boolean {
	for (const block of blocks) {
		const first = addDays(localDateOf(start, block.timeZone), -1);
		const last = addDays(localDateOf(end, block.timeZone), 1);
		for (let date = first; date <= last; date = addDays(date, 1)) {
			const interval = blockInterval(block, date);
			if (interval && interval.start < end && interval.end > start) return true;
		}
	}
	return false;
}

function bookingCounts(busy: BookingBusyInterval[], event: BookingEventRecord): Map<string, number> {
	const counts = new Map<string, number>();
	for (const interval of busy) {
		if (interval.bookingEventId !== event.id || !interval.hostId) continue;
		const key = `${localDateOf(interval.startsAt, event.timeZone)}\u0000${interval.hostId}`;
		counts.set(key, (counts.get(key) ?? 0) + 1);
	}
	return counts;
}

function dayAtLimit(localDate: string, event: BookingEventRecord, maxPerDay: number | null, counts: Map<string, number>): boolean {
	if (!maxPerDay || maxPerDay <= 0) return false;
	return event.hostIds.some((hostId) => (counts.get(`${localDate}\u0000${hostId}`) ?? 0) >= maxPerDay);
}

function busyOverlaps(busy: BookingBusyInterval[], start: Date, end: Date): boolean {
	return busy.some((interval) => interval.startsAt < end && interval.endsAt > start);
}

function capacityOf(event: BookingEventRecord): number {
	return Number.isInteger(event.capacity) && (event.capacity as number) >= 1 ? event.capacity as number : 1;
}

/** Bookings of this event at the exact same slot fill its seats instead of blocking the slot as a foreign event. */
function sameEventSeats(busy: BookingBusyInterval[], event: BookingEventRecord, start: Date, end: Date): BookingBusyInterval[] {
	return busy.filter((interval) => interval.bookingEventId === event.id && interval.startsAt.getTime() === start.getTime() && interval.endsAt.getTime() === end.getTime());
}

function remainingSeats(event: BookingEventRecord, start: Date, end: Date, busy: BookingBusyInterval[], reserved?: Map<string, number>): number {
	const capacity = capacityOf(event);
	const seatsByHost = new Map<string, number>();
	for (const interval of sameEventSeats(busy, event, start, end)) {
		const hostId = interval.hostId ?? "";
		seatsByHost.set(hostId, (seatsByHost.get(hostId) ?? 0) + 1);
	}
	const marked = Math.max(0, ...seatsByHost.values());
	const stored = reserved?.get(start.toISOString()) ?? 0;
	return Math.max(0, capacity - Math.max(marked, stored));
}

function otherBusy(busy: BookingBusyInterval[], seats: BookingBusyInterval[]): BookingBusyInterval[] {
	if (!seats.length) return busy;
	const ignored = new Set(seats);
	return busy.filter((interval) => !ignored.has(interval));
}

/**
 * Pure slot computation: no database access. The loader expands calendar occurrences into `busy`, and callers pass
 * rules, overrides and blocks as stored. With no extra rows every default reproduces the historical slot list.
 */
export function computeBookingSlots({
	event,
	rules,
	overrides,
	blocks,
	busy,
	reserved,
	now,
}: {
	event: BookingEventRecord;
	rules?: Partial<BookingRules> | null;
	overrides?: BookingDateOverride[];
	blocks?: BookingBlock[];
	busy?: BookingBusyInterval[];
	reserved?: Map<string, number>;
	now: Date;
}): BookingSlot[] {
	const resolvedRules = normalizeBookingRules(rules);
	const overrideByDate = new Map((overrides ?? []).map((override) => [override.date, override]));
	const counts = bookingCounts(busy ?? [], event);
	const today = zonedDateFields(now, event.timeZone);
	today.setUTCHours(0, 0, 0, 0);
	const slots: BookingSlot[] = [];

	for (let offset = 0; offset < resolvedRules.maxDaysAhead; offset++) {
		const day = new Date(today.getTime() + offset * DAY_MS);
		const localDate = day.toISOString().slice(0, 10);
		const weekday = day.getUTCDay();
		const ranges = rangesForDay(event, resolvedRules, overrideByDate.get(localDate), weekday);
		if (!ranges?.length || dayAtLimit(localDate, event, resolvedRules.maxPerDay, counts)) continue;
		for (const range of ranges) {
			const rangeEnd = timeToMinutes(range.endTime);
			for (let minute = timeToMinutes(range.startTime); minute + event.durationMinutes <= rangeEnd; minute += 15) {
				const time = formatTime(minute);
				const slot = slotFor(event, localDate, time);
				if (!slot || slot.startsAt.getTime() < now.getTime() + resolvedRules.minNoticeMinutes * 60_000) continue;
				const seats = sameEventSeats(busy ?? [], event, slot.startsAt, slot.endsAt);
				const remaining = remainingSeats(event, slot.startsAt, slot.endsAt, busy ?? [], reserved);
				if (remaining <= 0) continue;
				if (blockConflicts(blocks ?? [], slot.startsAt, slot.endsAt)) continue;
				const paddedStart = new Date(slot.startsAt.getTime() - resolvedRules.bufferBeforeMinutes * 60_000);
				const paddedEnd = new Date(slot.endsAt.getTime() + resolvedRules.bufferAfterMinutes * 60_000);
				if (busyOverlaps(otherBusy(busy ?? [], seats), paddedStart, paddedEnd)) continue;
				slots.push({ startsAt: slot.startsAt.toISOString(), endsAt: slot.endsAt.toISOString(), localDate, time, remaining, capacity: capacityOf(event) });
			}
		}
	}
	return slots;
}

/** Whether one requested slot is still offered under the event's current rules, overrides and blocks. */
export function bookingSlotAllowed({
	event,
	rules,
	overrides,
	blocks,
	busy,
	reserved,
	startsAt,
	endsAt,
	now,
}: {
	event: BookingEventRecord;
	rules?: Partial<BookingRules> | null;
	overrides?: BookingDateOverride[];
	blocks?: BookingBlock[];
	busy?: BookingBusyInterval[];
	reserved?: Map<string, number>;
	startsAt: Date;
	endsAt: Date;
	now: Date;
}): boolean {
	const resolvedRules = normalizeBookingRules(rules);
	const local = zonedDateFields(startsAt, event.timeZone);
	const localDate = local.toISOString().slice(0, 10);
	const time = local.toISOString().slice(11, 16);
	if (startsAt.getTime() < now.getTime() + resolvedRules.minNoticeMinutes * 60_000) return false;
	if (blockConflicts(blocks ?? [], startsAt, endsAt)) return false;
	const override = (overrides ?? []).find((item) => item.date === localDate);
	const ranges = rangesForDay(event, resolvedRules, override, local.getUTCDay());
	if (!ranges?.some((range) => time >= range.startTime && timeToMinutes(time) + event.durationMinutes <= timeToMinutes(range.endTime))) return false;
	const counts = bookingCounts(busy ?? [], event);
	if (dayAtLimit(localDate, event, resolvedRules.maxPerDay, counts)) return false;
	if (remainingSeats(event, startsAt, endsAt, busy ?? [], reserved) <= 0) return false;
	const seats = sameEventSeats(busy ?? [], event, startsAt, endsAt);
	const paddedStart = new Date(startsAt.getTime() - resolvedRules.bufferBeforeMinutes * 60_000);
	const paddedEnd = new Date(endsAt.getTime() + resolvedRules.bufferAfterMinutes * 60_000);
	return !busyOverlaps(otherBusy(busy ?? [], seats), paddedStart, paddedEnd);
}
