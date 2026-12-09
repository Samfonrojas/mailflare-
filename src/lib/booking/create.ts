import { eq, inArray, sql, type SQL } from "drizzle-orm";
import { getDb } from "@/db";
import { bookingEvents, bookingReservations, calendarEvents } from "@/db/schema";
import { charIndex } from "@/db/sql";
import { newId } from "@/lib/ids";
import { getBookingBlocksForHosts } from "./blocks";
import { bookingMarker } from "./markers";
import { getBookingEventRules } from "./rules";
import { blockConflicts, DEFAULT_BOOKING_RULES } from "./slots";
import type { BookingEventRecord } from "./types";

const COLUMNS = [
	"id", "user_id", "mailbox_id", "title", "description", "location", "attendees", "color", "repeat", "repeat_days",
	"excluded_occurrences", "time_zone", "starts_at", "ends_at", "created_at", "updated_at",
];

function identifiers(names: string[]): SQL {
	return sql.join(names.map((name) => sql.identifier(name)), sql`, `);
}

/**
 * Inserts one calendar event per host, but only when none of the hosts is busy, in a single statement so two
 * guests cannot take the same slot. Unanswered invitations (response_status needs-action) do not block, matching
 * availableBookingSlots, so every offered slot can be booked. Returns whether every host was booked.
 *
 * Blocks are re-read here so a page left open before time off was added cannot book it, and the conflict window is
 * padded by the event's buffers. The atomic no-double-booking check stays in the single INSERT.
 */
export async function createBookedCalendarEvents(env: CloudflareEnv, event: BookingEventRecord, guestName: string, guestEmail: string, startsAt: string, endsAt: string, guestEmails: string[] = [], notes = ""): Promise<boolean> {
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
	let capacity = Number.isInteger(event.capacity) && (event.capacity as number) >= 1 ? event.capacity as number : 1;
	let reservationId: string | null = null;
	if (event.id) {
		const [available] = await db.select({ capacity: bookingEvents.capacity }).from(bookingEvents).where(eq(bookingEvents.id, event.id)).limit(1);
		if (available) {
			capacity = Number.isInteger(available.capacity) && available.capacity >= 1 ? available.capacity : 1;
			reservationId = newId("res");
			await db.run(sql`insert into ${bookingReservations} (${identifiers(["id", "event_id", "starts_at", "created_at"])})
				select ${reservationId}, ${event.id}, ${startSeconds}, ${nowSeconds} from (select 1) as seed
				where (select count(*) from ${bookingReservations} as reserved
					where reserved.${sql.identifier("event_id")} = ${event.id} and reserved.${sql.identifier("starts_at")} = ${startSeconds})
					< (select available.${sql.identifier("capacity")} from ${bookingEvents} as available where available.${sql.identifier("id")} = ${event.id})`);
			const [saved] = await db.select({ id: bookingReservations.id }).from(bookingReservations).where(eq(bookingReservations.id, reservationId));
			if (!saved) return false;
		}
	}
	const conflictStart = startSeconds - rules.bufferBeforeMinutes * 60;
	const conflictEnd = endSeconds + rules.bufferAfterMinutes * 60;
	const eventIds = hostIds.map(() => newId("evt"));
	const requested = sql.join(hostIds.map((id, index) => sql`select ${id} as host_id, ${eventIds[index]} as event_id`), sql` union all `);
	const hostList = sql.join(hostIds.map((id) => sql`${id}`), sql`, `);
	const description = [`Booked by ${guestName} (${guestEmail})`, notes, event.id ? bookingMarker(event.id) : ""].filter(Boolean).join("\n\n");
	// With more than one seat, earlier bookings of this same event only fill its seats; they are not a host
	// conflict. Legacy single-seat events keep counting them, so the historical no-double-booking rule holds.
	const sameEventSeats = capacity > 1 && event.id
		? sql`and (busy.${sql.identifier("description")} is null or ${charIndex(sql`busy.${sql.identifier("description")}`, bookingMarker(event.id))} = 0)`
		: sql.empty();
	try {
		await db.run(sql`insert into ${calendarEvents} (${identifiers(COLUMNS)})
			select requested_hosts.event_id, requested_hosts.host_id, null, ${`${event.name} with ${guestName}`}, ${description}, ${event.location},
				${JSON.stringify([guestEmail, ...guestEmails])}, ${event.color}, 'none', '[]', '[]', ${event.timeZone}, ${startSeconds}, ${endSeconds}, ${nowSeconds}, ${nowSeconds}
			from (${requested}) requested_hosts
			where (select count(*) from ${calendarEvents} busy where busy.${sql.identifier("user_id")} in (${hostList}) and busy.${sql.identifier("repeat")} = 'none'
				and (busy.${sql.identifier("response_status")} is null or busy.${sql.identifier("response_status")} <> 'needs-action')
				and busy.${sql.identifier("starts_at")} < ${conflictEnd} and busy.${sql.identifier("ends_at")} > ${conflictStart} ${sameEventSeats}) = 0`);
	} catch {
		if (reservationId) await db.delete(bookingReservations).where(eq(bookingReservations.id, reservationId));
		return false;
	}
	// Count the rows this call wrote instead of trusting `meta.changes`: D1 also counts the rows the
	// `dav_changes_calendar_events_ai` trigger inserts, so a successful booking reported twice the host count.
	const written = await db.select({ id: calendarEvents.id }).from(calendarEvents).where(inArray(calendarEvents.id, eventIds));
	if (written.length !== hostIds.length) {
		if (reservationId) await db.delete(bookingReservations).where(eq(bookingReservations.id, reservationId));
		return false;
	}
	return true;
}
