import { and, eq, gt, gte, inArray, isNull, lt, lte, ne, or } from "drizzle-orm";
import { getDb } from "@/db";
import { bookingReservations, calendarEventOverrides, calendarEvents } from "@/db/schema";
import { chunkIds } from "@/lib/calendar/chunks";
import { expandToolEvents, type ToolOccurrenceOverride } from "@/lib/calendar/tool-occurrences";
import { isMissingTableError } from "@/lib/database-errors";
import { dateFromZonedFields, zonedDateFields } from "@/lib/time/utils";
import { getBookingBlocksForHosts } from "./blocks";
import { calendarEventBookingId } from "./markers";
import { getBookingDateOverrides, getBookingEventRules } from "./rules";
import { computeBookingSlots } from "./slots";
import type { BookingBusyInterval, BookingEventRecord } from "./types";

export async function availableBookingSlots(env: CloudflareEnv, event: BookingEventRecord) {
	const now = new Date();
	const db = getDb(env);
	const [rules, overrides, blocks] = await Promise.all([
		getBookingEventRules(db, event.id),
		getBookingDateOverrides(db, event.id),
		getBookingBlocksForHosts(db, event.hostIds),
	]);
	const today = zonedDateFields(now, event.timeZone);
	today.setUTCHours(0, 0, 0, 0);
	const windowStart = dateFromZonedFields(today, event.timeZone);
	const end = new Date(now.getTime() + (rules.maxDaysAhead + 2) * 86_400_000);
	const existing = await db.select().from(calendarEvents).where(and(inArray(calendarEvents.userId, event.hostIds), lt(calendarEvents.startsAt, end), or(gt(calendarEvents.endsAt, windowStart), ne(calendarEvents.repeat, "none")), or(isNull(calendarEvents.responseStatus), ne(calendarEvents.responseStatus, "needs-action"))));
	// Moved/extra occurrences block at their override time: one map for the whole host set, in D1-safe chunks.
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
		busy.push({ startsAt: new Date(occurrence.startsAt), endsAt: new Date(occurrence.endsAt), hostId: row.userId, bookingEventId: calendarEventBookingId(row, event) });
	}
	const reserved = await reservationCounts(db, event.id, windowStart, end);
	return computeBookingSlots({ event, rules, overrides, blocks, busy, reserved, now });
}

/** Reservations are the source of truth for how many seats are gone at each start time. */
async function reservationCounts(db: ReturnType<typeof getDb>, eventId: string, windowStart: Date, end: Date): Promise<Map<string, number>> {
	const counts = new Map<string, number>();
	if (!eventId) return counts;
	try {
		const rows = await db.select({ startsAt: bookingReservations.startsAt }).from(bookingReservations).where(and(eq(bookingReservations.eventId, eventId), gte(bookingReservations.startsAt, Math.floor(windowStart.getTime() / 1000)), lte(bookingReservations.startsAt, Math.floor(end.getTime() / 1000))));
		for (const row of rows) {
			const key = new Date(row.startsAt * 1000).toISOString();
			counts.set(key, (counts.get(key) ?? 0) + 1);
		}
	} catch (error) {
		if (!isMissingTableError(error)) throw error;
	}
	return counts;
}
