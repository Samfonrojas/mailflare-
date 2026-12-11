import { dateFromZonedFields, zonedDateFields } from "@/lib/time/utils";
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
	minNoticeMinutes: 0,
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
		minNoticeMinutes: boundedInteger(value?.minNoticeMinutes, 0, 0, 10080),
		maxDaysAhead: boundedInteger(value?.maxDaysAhead, 14, 1, 365),
		maxPerDay,
		capacityPerSlot: boundedInteger(value?.capacityPerSlot, 1, 1, 100),
		availabilityMode: value?.availabilityMode === "explicit" ? "explicit" : "weekly",
	};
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

/** Los rangos que el evento usa en una fecha, o null si está cerrado. Un override reemplaza el horario semanal. */
function rangesForDay(event: BookingEventRecord, rules: BookingRules, override: BookingDateOverride | undefined, weekday: number): BookingTimeRange[] | null {
	if (rules.availabilityMode === "explicit") return override ? override.timeRanges : null;
	if (override) return override.timeRanges;
	if (!event.weekdays.includes(weekday)) return null;
	return event.weekdayRanges?.[weekday] ?? event.timeRanges;
}

/**
 * Los bloqueos de «Horas no disponibles» ya no se aplican ni al cálculo de cupos ni a la reserva.
 * Se conserva la firma porque la reserva la invoca; las filas y los endpoints siguen intactos.
 */
export function blockConflicts(blocks: BookingBlock[], start: Date, end: Date): boolean {
	void blocks;
	void start;
	void end;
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

/** Filas escritas para una reserva de este evento en exactamente este cupo; cada anfitrión tiene una fila. */
function bookingsForSlot(busy: BookingBusyInterval[], event: BookingEventRecord, start: Date, end: Date): BookingBusyInterval[] {
	return busy.filter((interval) => interval.bookingEventId === event.id && interval.startsAt.getTime() === start.getTime() && interval.endsAt.getTime() === end.getTime());
}

/** Plazas ocupadas por reservas de este evento en exactamente este cupo: un evento compartido agrupa a sus asistentes. */
function sameSlotSeatCount(busy: BookingBusyInterval[], event: BookingEventRecord, start: Date, end: Date): number {
	const seats = new Map<string, number>();
	for (const interval of bookingsForSlot(busy, event, start, end)) {
		const hostId = interval.hostId ?? "";
		seats.set(hostId, (seats.get(hostId) ?? 0) + (interval.attendeeCount ?? 1));
	}
	return Math.max(0, ...seats.values());
}

/**
 * Las reservas de este evento en el cupo solicitado son capacidad, no conflictos: siguen disponibles hasta
 * alcanzar el cupo. Todo lo demás — eventos normales y reservas de otro evento — sigue bloqueando el cupo.
 */
function busyOverlaps(busy: BookingBusyInterval[], event: BookingEventRecord, start: Date, end: Date): boolean {
	const sameSlot = new Set(bookingsForSlot(busy, event, start, end));
	return busy.some((interval) => !sameSlot.has(interval) && interval.startsAt < end && interval.endsAt > start);
}

/**
 * Cálculo puro de cupos: sin acceso a base de datos. El cargador expande las ocurrencias del calendario en `busy`.
 * El parámetro `blocks` se mantiene por compatibilidad de la API, pero los bloqueos ya no se aplican.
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

/** Si un cupo solicitado sigue ofreciéndose según las reglas y los overrides del evento. */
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
