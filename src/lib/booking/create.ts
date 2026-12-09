import { inArray, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { calendarEvents } from "@/db/schema";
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
	const conflictStart = startSeconds - rules.bufferBeforeMinutes * 60;
	const conflictEnd = endSeconds + rules.bufferAfterMinutes * 60;
	const eventIds = hostIds.map(() => newId("evt"));
	const requested = sql.join(hostIds.map((id, index) => sql`select ${id} as host_id, ${eventIds[index]} as event_id`), sql` union all `);
	const hostList = sql.join(hostIds.map((id) => sql`${id}`), sql`, `);
	const columns = sql.join(COLUMNS.map((name) => sql.identifier(name)), sql`, `);
	const description = [`Booked by ${guestName} (${guestEmail})`, notes, event.id ? bookingMarker(event.id) : ""].filter(Boolean).join("\n\n");
	const marker = event.id ? `%${bookingMarker(event.id)}%` : null;
	const sameSlotExclusion = event.id
		? sql`and not (busy.${sql.identifier("starts_at")} = ${startSeconds} and busy.${sql.identifier("ends_at")} = ${endSeconds} and busy.${sql.identifier("description")} like ${marker})`
		: sql``;
	const capacityCheck = event.id
		? sql`and (select count(*) from ${calendarEvents} booked where booked.${sql.identifier("user_id")} = ${hostIds[0]}
			and booked.${sql.identifier("repeat")} = 'none' and booked.${sql.identifier("starts_at")} = ${startSeconds}
			and booked.${sql.identifier("ends_at")} = ${endSeconds} and booked.${sql.identifier("description")} like ${marker}) < ${rules.capacityPerSlot}`
		: sql``;
	// One INSERT decides both questions atomically: no unrelated event occupies the padded window, and this event has
	// room left in the slot. Rows written for earlier bookings of the same event at this exact slot are capacity, not
	// conflicts - a normal event (or another booking event) still blocks. Counting inserted ids afterwards avoids D1's
	// change-log trigger inflating meta.changes.
	await db.run(sql`insert into ${calendarEvents} (${columns})
		select requested_hosts.event_id, requested_hosts.host_id, null, ${`${event.name} with ${guestName}`}, ${description}, ${event.location},
			${JSON.stringify([guestEmail, ...guestEmails])}, ${event.color}, 'none', '[]', '[]', ${event.timeZone}, ${startSeconds}, ${endSeconds}, ${nowSeconds}, ${nowSeconds}
		from (${requested}) requested_hosts
		where (select count(*) from ${calendarEvents} busy where busy.${sql.identifier("user_id")} in (${hostList}) and busy.${sql.identifier("repeat")} = 'none'
			and (busy.${sql.identifier("response_status")} is null or busy.${sql.identifier("response_status")} <> 'needs-action')
			and busy.${sql.identifier("starts_at")} < ${conflictEnd} and busy.${sql.identifier("ends_at")} > ${conflictStart}
			${sameSlotExclusion}) = 0
		${capacityCheck}`);
	// Count the rows this call wrote instead of trusting `meta.changes`: D1 also counts the rows the
	// `dav_changes_calendar_events_ai` trigger inserts, so a successful booking reported twice the host count.
	const written = await db.select({ id: calendarEvents.id }).from(calendarEvents).where(inArray(calendarEvents.id, eventIds));
	return written.length === hostIds.length;
}
