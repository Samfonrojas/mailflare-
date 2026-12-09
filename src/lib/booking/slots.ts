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
	capacityPerSlot: 1,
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
		capacityPerSlot: boundedInteger(value?.capacityPerSlot, 1, 1, 100),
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
		counts.set(key, (counts.get(key) ?? 0) + (interval.attendeeCount ?? 1));
	}
	return counts;
}

function dayAtLimit(localDate: string, event: BookingEventRecord, maxPerDay: number | null, counts: Map<string, number>): boolean {
	if (!maxPerDay || maxPerDay <= 0) return false;
	return event.hostIds.some((hostId) => (counts.get(`${localDate}\u0000${hostId}`) ?? 0) >= maxPerDay);
}

/** Rows written for one booking of this event at exactly this slot; every host gets a row per booking. */
function bookingsForSlot(busy: BookingBusyInterval[], event: BookingEventRecord, start: Date, end: Date): BookingBusyInterval[] {
	return busy.filter((interval) => interval.bookingEventId === event.id && interval.startsAt.getTime() === start.getTime() && interval.endsAt.getTime() === end.getTime());
}

/** Seats filled by bookings of this event at exactly this slot: one shared event holds all its attendees. */
function sameSlotSeatCount(busy: BookingBusyInterval[], event: BookingEventRecord, start: Date, end: Date): number {
	const seats = new Map<string, number>();
	for (const interval of bookingsForSlot(busy, event, start, end)) {
		const hostId = interval.hostId ?? "";
		seats.set(hostId, (seats.get(hostId) ?? 0) + (interval.attendeeCount ?? 1));
	}
	return Math.max(0, ...seats.values());
}

/**
 * Bookings of this event at exactly the requested slot are capacity, not conflicts: they stay bookable until the
 * event's cap is reached. Everything else - normal events and bookings of another event - still blocks the slot.
 */
function busyOverlaps(busy: BookingBusyInterval[], event: BookingEventRecord, start: Date, end: Date): boolean {
	const sameSlot = new Set(bookingsForSlot(busy, event, start, end));
	return busy.some((interval) => !sameSlot.has(interval) && interval.startsAt < end && interval.endsAt > start);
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
	now,
}: {
	event: BookingEventRecord;
	rules?: Partial<BookingRules> | null;
	overrides?: BookingDateOverride[];
	blocks?: BookingBlock[];
	busy?: BookingBusyInterval[];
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
				if (blockConflicts(blocks ?? [], slot.startsAt, slot.endsAt)) continue;
				const paddedStart = new Date(slot.startsAt.getTime() - resolvedRules.bufferBeforeMinutes * 60_000);
				const paddedEnd = new Date(slot.endsAt.getTime() + resolvedRules.bufferAfterMinutes * 60_000);
				const seatsTaken = sameSlotSeatCount(busy ?? [], event, slot.startsAt, slot.endsAt);
				const remaining = Math.max(0, resolvedRules.capacityPerSlot - seatsTaken);
				if (remaining <= 0) continue;
				if (busyOverlaps(busy ?? [], event, paddedStart, paddedEnd)) continue;
				slots.push({ startsAt: slot.startsAt.toISOString(), endsAt: slot.endsAt.toISOString(), localDate, time, remaining, capacity: resolvedRules.capacityPerSlot });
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
	startsAt,
	endsAt,
	now,
}: {
	event: BookingEventRecord;
	rules?: Partial<BookingRules> | null;
	overrides?: BookingDateOverride[];
	blocks?: BookingBlock[];
	busy?: BookingBusyInterval[];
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
	const paddedStart = new Date(startsAt.getTime() - resolvedRules.bufferBeforeMinutes * 60_000);
	const paddedEnd = new Date(endsAt.getTime() + resolvedRules.bufferAfterMinutes * 60_000);
	if (sameSlotSeatCount(busy ?? [], event, startsAt, endsAt) >= resolvedRules.capacityPerSlot) return false;
	return !busyOverlaps(busy ?? [], event, paddedStart, paddedEnd);
}
