import { and, gt, inArray, isNull, lt, ne, notInArray, or } from "drizzle-orm";
import { getDb } from "@/db";
import { calendarEventOverrides, calendarEvents } from "@/db/schema";
import { chunkIds } from "@/lib/calendar/chunks";
import { expandToolEvents, type ToolOccurrenceOverride } from "@/lib/calendar/tool-occurrences";
import { dateFromZonedFields, zonedDateFields } from "@/lib/time/utils";
import { parseCalendarRepeatDays, parseExcludedOccurrences } from "@/lib/calendar/recurrence";
import { expandEvent, expandEventOccurrences } from "@/lib/calendar/rrule";
import { OFF_CALENDAR_RESPONSES } from "@/lib/calendar/response-status";
import { calendarEventBookingId } from "./markers";
import { getBookingDateOverrides, getBookingEventRules } from "./rules";
import { computeBookingSlots } from "./slots";
import type { BookingBusyInterval, BookingEventRecord, ExistingCalendarEvent } from "./types";

function validBookingInterval(value: unknown): number {
	return Number.isInteger(value) && (value as number) >= 1 && (value as number) <= 999 ? (value as number) : 1;
}

function daysInMonthUtc(year: number, month: number): number {
	return new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
}

/** Día del mes del enésimo `weekday` (0-6): semanas 1-5 desde el primero, -1 el último; una semana inexistente cae en la última. */
function nthWeekdayOfMonth(year: number, month: number, weekday: number, week: number): number {
	const dim = daysInMonthUtc(year, month);
	if (week === -1) {
		const lastDow = new Date(Date.UTC(year, month, dim)).getUTCDay();
		return dim - ((lastDow - weekday + 7) % 7);
	}
	const firstDow = new Date(Date.UTC(year, month, 1)).getUTCDay();
	let date = 1 + ((weekday - firstDow + 7) % 7) + (week - 1) * 7;
	while (date > dim) date -= 7;
	return date;
}

type BookingOverride = { occurrenceMs: number; startsAt: Date; endsAt: Date };

/** Si la regla de `event` tiene una ocurrencia en el día natural `day` (campos UTC de medianoche de su zona). */
function ruleOccursOnDay(event: ExistingCalendarEvent, day: Date, firstWall: Date, interval: number): boolean {
	const days = Math.round((Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate()) - Date.UTC(firstWall.getUTCFullYear(), firstWall.getUTCMonth(), firstWall.getUTCDate())) / 86_400_000);
	if (days < 0) return false;
	const months = (day.getUTCFullYear() - firstWall.getUTCFullYear()) * 12 + day.getUTCMonth() - firstWall.getUTCMonth();
	if (event.repeat === "daily") return days % interval === 0;
	if (event.repeat === "weekly") return days % (7 * interval) === 0;
	// Una repetición por días listados avanza día a día, así que su intervalo siempre es 1.
	if (event.repeat === "weekdays") return parseCalendarRepeatDays(event.repeatDays).includes(day.getUTCDay());
	if (event.repeat === "yearly") {
		const years = day.getUTCFullYear() - firstWall.getUTCFullYear();
		if (years < 0 || years % interval !== 0 || day.getUTCMonth() !== firstWall.getUTCMonth()) return false;
		// 29 de febrero se ajusta al 28 fuera de años bisiestos, igual que el calendario.
		return day.getUTCDate() === Math.min(firstWall.getUTCDate(), daysInMonthUtc(day.getUTCFullYear(), day.getUTCMonth()));
	}
	if (event.repeat === "monthly") {
		if (months < 0 || months % interval !== 0) return false;
		const dim = daysInMonthUtc(day.getUTCFullYear(), day.getUTCMonth());
		if (Number.isInteger(event.repeatWeekday) && (event.repeatWeekday as number) >= 0 && (event.repeatWeekday as number) <= 6
			&& Number.isInteger(event.repeatWeek) && (((event.repeatWeek as number) >= 1 && (event.repeatWeek as number) <= 5) || event.repeatWeek === -1)) {
			return day.getUTCDate() === nthWeekdayOfMonth(day.getUTCFullYear(), day.getUTCMonth(), event.repeatWeekday as number, event.repeatWeek as number);
		}
		return day.getUTCDate() === Math.min(event.repeatAnchorDay ?? firstWall.getUTCDate(), dim);
	}
	return false;
}

export function repeatsDuring(event: ExistingCalendarEvent, start: Date, end: Date, overrides?: BookingOverride[]): boolean {
	if (event.repeat === "custom") return expandEventOccurrences(event, start, end, 1).length > 0;
	const first = event.startsAt;
	const duration = event.endsAt.getTime() - first.getTime();
	if (event.repeat === "none") return first < end && event.endsAt > start;
	const zone = event.timeZone || "UTC";
	const interval = event.repeat === "weekdays" ? 1 : validBookingInterval(event.repeatInterval);
	const firstWall = zonedDateFields(first, zone);
	const candidate = zonedDateFields(new Date(start.getTime() - duration), zone);
	const excluded = new Set(parseExcludedOccurrences(event.excludedOccurrences));
	const byMs = new Map((overrides ?? []).map((override) => [override.occurrenceMs, override]));
	// Las ocurrencias decididas abajo cuentan; una exclusión gana incluso sobre una ocurrencia movida, como en el calendario.
	const decided = new Set<number>();
	for (let offset = 0; offset < Math.ceil(duration / 86_400_000) + 2; offset++) {
		const day = new Date(candidate);
		day.setUTCDate(day.getUTCDate() + offset);
		day.setUTCHours(firstWall.getUTCHours(), firstWall.getUTCMinutes(), firstWall.getUTCSeconds(), firstWall.getUTCMilliseconds());
		if (!ruleOccursOnDay(event, day, firstWall, interval)) continue;
		const occurrence = dateFromZonedFields(day, zone);
		if (occurrence < first || (event.repeatUntil && occurrence >= event.repeatUntil) || excluded.has(occurrence.getTime())) {
			decided.add(occurrence.getTime());
			continue;
		}
		decided.add(occurrence.getTime());
		// Una ocurrencia movida bloquea a su nueva hora, no a la original.
		const override = byMs.get(occurrence.getTime());
		const blockedStart = override?.startsAt ?? occurrence;
		const blockedEnd = override ? override.endsAt : new Date(occurrence.getTime() + duration);
		if (blockedStart < end && blockedEnd > start) return true;
	}
	// Las ocurrencias adicionales (RDATE) bloquean a sus propias horas.
	for (const override of byMs.values()) {
		if (excluded.has(override.occurrenceMs) || decided.has(override.occurrenceMs)) continue;
		if (override.startsAt < end && override.endsAt > start) return true;
	}
	return false;
}

/**
 * `(inicio, fin) => ocupado` para una petición que comprueba muchos cupos contra los mismos eventos: una regla
 * personalizada se expande una sola vez en [desde, hasta) y cada cupo solo compara números.
 */
export function busyCheck(events: ExistingCalendarEvent[], from: Date, to: Date, overridesById?: Map<string, BookingOverride[]>): (start: Date, end: Date) => boolean {
	// Una regla cuyo recorrido agotó el presupuesto puede tener ocurrencias no vistas: cuenta como ocupada en toda la ventana (null).
	const custom = new Map<ExistingCalendarEvent, Date[] | null>();
	for (const event of events) if (event.repeat === "custom") { const { starts, exhausted } = expandEvent(event, new Date(from.getTime() - (event.endsAt.getTime() - event.startsAt.getTime())), to, 2000); custom.set(event, exhausted ? null : starts); }
	return (start, end) => events.some((event) => {
		const starts = custom.get(event);
		if (starts === null) return true;
		if (!starts) return repeatsDuring(event, start, end, overridesById?.get(event.id));
		const duration = event.endsAt.getTime() - event.startsAt.getTime();
		return starts.some((at) => at < end && at.getTime() + duration > start.getTime());
	});
}

// `days` se acepta por compatibilidad con la API original; el horizonte sigue viniendo de rules.maxDaysAhead,
// que es el valor configurado que usan tanto el panel como el motor de cupos. Los bloqueos ya no se consultan.
export async function availableBookingSlots(env: CloudflareEnv, event: BookingEventRecord, days = 14) {
	const now = new Date();
	const db = getDb(env);
	const [rules, overrides] = await Promise.all([
		getBookingEventRules(db, event.id),
		getBookingDateOverrides(db, event.id),
	]);
	const today = zonedDateFields(now, event.timeZone);
	today.setUTCHours(0, 0, 0, 0);
	const windowStart = dateFromZonedFields(today, event.timeZone);
	const end = new Date(now.getTime() + (rules.maxDaysAhead + 2) * 86_400_000);
	const existing = await db.select().from(calendarEvents).where(and(inArray(calendarEvents.userId, event.hostIds), lt(calendarEvents.startsAt, end), or(gt(calendarEvents.endsAt, windowStart), ne(calendarEvents.repeat, "none")), or(isNull(calendarEvents.responseStatus), notInArray(calendarEvents.responseStatus, [...OFF_CALENDAR_RESPONSES]))));
	// Las ocurrencias movidas o adicionales bloquean a su nueva hora: un mapa para todo el conjunto de anfitriones, en bloques seguros para D1.
	const overridesById = new Map<string, ToolOccurrenceOverride[]>();
	if (existing.length) {
		for (const chunk of chunkIds(existing.map((row) => row.id))) {
			const rows = await db.select().from(calendarEventOverrides).where(inArray(calendarEventOverrides.eventId, chunk));
			for (const row of rows) {
				const list = overridesById.get(row.eventId) ?? [];
				list.push({ occurrenceMs: row.occurrenceMs, startsAt: row.startsAt, endsAt: row.endsAt });
				overridesById.set(row.eventId, list);
			}
		}
	}
	const byId = new Map(existing.map((row) => [row.id, row]));
	const busy: BookingBusyInterval[] = [];
	for (const occurrence of expandToolEvents(existing, windowStart, end, 5000, overridesById)) {
		const row = byId.get(occurrence.seriesId);
		if (!row) continue;
		busy.push({ startsAt: new Date(occurrence.startsAt), endsAt: new Date(occurrence.endsAt), hostId: row.userId, bookingEventId: calendarEventBookingId(row, event), attendeeCount: attendeeCount(row.attendees) });
	}
	// El cupo vive en booking_event_rules.capacity_per_slot y las plazas tomadas son los asistentes del evento
	// de calendario compartido, así que no hace falta una tabla de reservas (el esquema D1 sigue en 0110).
	return computeBookingSlots({ event, rules, overrides, busy, now });
}

/** Personas en un evento de reserva compartido; una lista ausente o mal formada cuenta como la reserva histórica única. */
function attendeeCount(value: string | null | undefined): number {
	try {
		const parsed = JSON.parse(value ?? "[]");
		return Array.isArray(parsed) && parsed.length > 0 ? parsed.length : 1;
	} catch {
		return 1;
	}
}
