import { and, asc, eq, gt, inArray, or, sql, type SQL } from "drizzle-orm";
import { getDb } from "@/db";
import { calendarEvents } from "@/db/schema";
import { charIndex, concatText, jsonArrayAppendUnique, jsonArrayLength } from "@/db/sql";
import { OFF_CALENDAR_RESPONSES } from "@/lib/calendar/response-status";
import { newId } from "@/lib/ids";
import { getBookingBlocksForHosts } from "./blocks";
import { bookingMarker } from "./markers";
import { getBookingEventRules } from "./rules";
import { blockConflicts, DEFAULT_BOOKING_RULES } from "./slots";
import type { BookingEventRecord } from "./types";

const COLUMNS = [
	"id", "user_id", "mailbox_id", "title", "description", "invite_message_id", "location", "attendees", "color", "repeat", "repeat_days",
	"excluded_occurrences", "time_zone", "starts_at", "ends_at", "created_at", "updated_at",
];

function identifiers(names: string[]): SQL {
	return sql.join(names.map((name) => sql.identifier(name)), sql`, `);
}

/** El vínculo del evento va en invite_message_id; los eventos anteriores lo dejaban en la descripción. */
function markedWith(marker: string): SQL {
	return or(eq(calendarEvents.inviteMessageId, marker), gt(charIndex(calendarEvents.description, marker), 0))!;
}

/** The guest addresses stored in an event's attendees JSON; malformed or non-string entries are ignored. */
function attendeeEmails(value: string | null | undefined): string[] {
	try {
		const parsed = JSON.parse(value ?? "[]");
		return Array.isArray(parsed) ? parsed.filter((email): email is string => typeof email === "string") : [];
	} catch {
		return [];
	}
}

/**
 * Books a slot for one guest, but only when none of the hosts is busy, in a single statement so two guests cannot
 * take the same slot. Unanswered invitations (response_status needs-action) do not block, matching
 * availableBookingSlots, so every offered slot can be booked. Returns whether every host was booked.
 *
 * Every guest of the same booking event and slot joins one shared calendar event per host: an existing event is
 * updated in place instead of adding another row, so hosts keep one event with the full attendee list. Capacity
 * comes from booking_event_rules.capacity_per_slot (schema 0110) and the taken seats are the attendees of that
 * shared event, so no extra reservations table is needed. Blocks are re-read here so a page left open before time
 * off was added cannot book it, and the conflict window is padded by the event's buffers.
 */
export async function createBookedCalendarEvents(env: CloudflareEnv, event: BookingEventRecord, guestName: string, guestEmail: string, startsAt: string, endsAt: string, notes = ""): Promise<boolean> {
	const hostIds = event.hostIds;
	const startSeconds = Math.floor(new Date(startsAt).getTime() / 1000);
	const endSeconds = Math.floor(new Date(endsAt).getTime() / 1000);
	const nowSeconds = Math.floor(Date.now() / 1000);
	const db = getDb(env);
	const [rules, blocks] = await Promise.all([
		event.id ? getBookingEventRules(db, event.id) : Promise.resolve(DEFAULT_BOOKING_RULES),
		getBookingBlocksForHosts(db, hostIds),
	]);
	if (blockConflicts(blocks, new Date(startsAt), new Date(endsAt))) return false;
	// Samuel's capacity lives in booking_event_rules.capacity_per_slot, not a capacity column on booking_events.
	const capacity = rules.capacityPerSlot;
	const conflictStart = startSeconds - rules.bufferBeforeMinutes * 60;
	const conflictEnd = endSeconds + rules.bufferAfterMinutes * 60;
	const marker = event.id ? bookingMarker(event.id) : "";
	// El texto visible y editable es solo español; el vínculo interno viaja en invite_message_id.
	const description = [`Reservado por ${guestName} (${guestEmail})`, notes].filter(Boolean).join("\n\n");
	// The oldest event for this booking event and slot is the shared one; legacy duplicates are left alone.
	const shared = new Map<string, { id: string; attendees: string }>();
	if (event.id) {
		for (const hostId of hostIds) {
			const [row] = await db.select({ id: calendarEvents.id, attendees: calendarEvents.attendees }).from(calendarEvents).where(and(
				eq(calendarEvents.userId, hostId),
				eq(calendarEvents.startsAt, new Date(startSeconds * 1000)),
				eq(calendarEvents.endsAt, new Date(endSeconds * 1000)),
				markedWith(marker),
			)).orderBy(asc(calendarEvents.createdAt)).limit(1);
			if (row && attendeeEmails(row.attendees).length) shared.set(hostId, row);
		}
	}
	// A host without a shared event still needs the full list, so every host ends with the same attendees.
	const attendees: string[] = [];
	for (const row of shared.values()) for (const email of attendeeEmails(row.attendees)) if (!attendees.includes(email)) attendees.push(email);
	if (!attendees.includes(guestEmail)) attendees.push(guestEmail);
	// Seats already gone: attendee count on a shared event, or the number of legacy rows for that host.
	let occupied = 0;
	if (event.id) {
		for (const hostId of hostIds) {
			const [row] = await db.select({ count: sql<number>`count(*)` }).from(calendarEvents).where(and(
				eq(calendarEvents.userId, hostId),
				eq(calendarEvents.startsAt, new Date(startSeconds * 1000)),
				eq(calendarEvents.endsAt, new Date(endSeconds * 1000)),
				eq(calendarEvents.repeat, "none"),
				markedWith(marker),
			));
			const legacyRows = Number(row?.count ?? 0);
			// A shared event holds the seats in its attendees list; legacy one-guest-per-row bookings are
			// counted as rows. Taking the larger of the two also covers a mix of both shapes.
			occupied = Math.max(occupied, legacyRows, shared.has(hostId) ? attendeeEmails(shared.get(hostId)?.attendees).length : 0);
		}
		if (occupied >= capacity) return false;
	}
	const freshHosts = hostIds.filter((hostId) => !shared.has(hostId));
	const eventIds = freshHosts.map(() => newId("evt"));
	// Earlier bookings of this event at this exact slot fill its seats; they are not a host conflict. Legacy
	// single-seat events keep counting them, so the historical no-double-booking rule holds.
	const sameSlotExclusion = capacity > 1 && event.id
		? sql`and not (busy.${sql.identifier("starts_at")} = ${startSeconds} and busy.${sql.identifier("ends_at")} = ${endSeconds} and (coalesce(busy.${sql.identifier("invite_message_id")}, '') = ${marker} or busy.${sql.identifier("description")} like ${`%${marker}%`}))`
		: sql``;
	const hostList = sql.join(hostIds.map((id) => sql`${id}`), sql`, `);
	// The same events availableBookingSlots ignores: declined, cancelled and not-yet-answered ones are not on the calendar.
	const offCalendar = sql.join(OFF_CALENDAR_RESPONSES.map((status) => sql`${status}`), sql`, `);
	// The INSERT guards hosts that need a new event. When every host already has one, the same guard has to run
	// before appending to those shared rows: a personal event added since then must still block the slot.
	if (shared.size && !freshHosts.length) {
		const busy = await db.get(sql`select 1 as busy from ${calendarEvents} busy where busy.${sql.identifier("user_id")} in (${hostList}) and busy.${sql.identifier("repeat")} = 'none'
			and (busy.${sql.identifier("response_status")} is null or busy.${sql.identifier("response_status")} not in (${offCalendar}))
			and busy.${sql.identifier("starts_at")} < ${conflictEnd} and busy.${sql.identifier("ends_at")} > ${conflictStart} ${sameSlotExclusion} limit 1`);
		if (busy) return false;
	}
	try {
		if (freshHosts.length) {
			const requested = sql.join(freshHosts.map((id, index) => sql`select ${id} as host_id, ${eventIds[index]} as event_id`), sql` union all `);
			await db.run(sql`insert into ${calendarEvents} (${identifiers(COLUMNS)})
				select requested_hosts.event_id, requested_hosts.host_id, null, ${`${event.name} con ${guestName}`}, ${description}, ${marker || null}, ${event.location},
					${JSON.stringify(shared.size ? attendees : [guestEmail])}, ${event.color}, 'none', '[]', '[]', ${event.timeZone}, ${startSeconds}, ${endSeconds}, ${nowSeconds}, ${nowSeconds}
				from (${requested}) requested_hosts
				where (select count(*) from ${calendarEvents} busy where busy.${sql.identifier("user_id")} in (${hostList}) and busy.${sql.identifier("repeat")} = 'none'
					and (busy.${sql.identifier("response_status")} is null or busy.${sql.identifier("response_status")} not in (${offCalendar}))
					and busy.${sql.identifier("starts_at")} < ${conflictEnd} and busy.${sql.identifier("ends_at")} > ${conflictStart} ${sameSlotExclusion}) = 0
				and ${occupied} < ${capacity}`);
		}
	} catch {
		return false;
	}
	// Count the rows this call wrote instead of trusting `meta.changes`: D1 also counts the rows the
	// `dav_changes_calendar_events_ai` trigger inserts, so a successful booking reported twice the host count.
	if (eventIds.length) {
		const written = await db.select({ id: calendarEvents.id }).from(calendarEvents).where(inArray(calendarEvents.id, eventIds));
		if (written.length !== eventIds.length) {
			if (eventIds.length) await db.delete(calendarEvents).where(inArray(calendarEvents.id, eventIds));
			return false;
		}
	}
	const alsoBooked = `\n\nTambién reservado por ${guestName} (${guestEmail})`;
	for (const row of shared.values()) {
		try {
			// El guarda de longitud JSON evita que un evento compartido lleno tome otro cupo si dos peticiones compiten.
			await db.run(sql`update ${calendarEvents}
				set ${sql.identifier("attendees")} = ${jsonArrayAppendUnique(calendarEvents.attendees, guestEmail)},
					${sql.identifier("description")} = ${concatText(sql`${calendarEvents.description}`, alsoBooked)},
					${sql.identifier("invite_message_id")} = ${marker},
					${sql.identifier("updated_at")} = ${nowSeconds}
				where ${sql.identifier("id")} = ${row.id} and coalesce(${jsonArrayLength(calendarEvents.attendees)}, 0) < ${capacity}`);
		} catch {
			if (eventIds.length) await db.delete(calendarEvents).where(inArray(calendarEvents.id, eventIds));
			return false;
		}
		const [saved] = await db.select({ attendees: calendarEvents.attendees }).from(calendarEvents).where(eq(calendarEvents.id, row.id));
		if (!saved || !attendeeEmails(saved.attendees).includes(guestEmail)) {
			if (eventIds.length) await db.delete(calendarEvents).where(inArray(calendarEvents.id, eventIds));
			return false;
		}
	}
	return true;
}
