import { and, gt, inArray, isNull, lt, ne, or } from "drizzle-orm";
import { getDb } from "@/db";
import { calendarEventOverrides, calendarEvents } from "@/db/schema";
import { chunkIds } from "@/lib/calendar/chunks";
import { expandToolEvents, type ToolOccurrenceOverride } from "@/lib/calendar/tool-occurrences";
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
		busy.push({ startsAt: new Date(occurrence.startsAt), endsAt: new Date(occurrence.endsAt), hostId: row.userId, bookingEventId: calendarEventBookingId(row, event), attendeeCount: attendeeCount(row.attendees) });
	}
	// Capacity lives in booking_event_rules.capacity_per_slot and the seats already taken are the attendee counts
	// on the shared calendar event, so no reservation table is needed (D1 schema stays at 0110).
	return computeBookingSlots({ event, rules, overrides, blocks, busy, now });
}

/** People in a shared booking event; a missing or malformed list counts as the historical single booking. */
function attendeeCount(value: string | null | undefined): number {
	try {
		const parsed = JSON.parse(value ?? "[]");
		return Array.isArray(parsed) && parsed.length > 0 ? parsed.length : 1;
	} catch {
		return 1;
	}
}
