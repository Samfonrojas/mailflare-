import { eq } from "drizzle-orm";
import type { getDb } from "@/db";
import { bookingDateOverrides, bookingEventRules } from "@/db/schema";
import { isMissingTableError } from "@/lib/database-errors";
import { newId } from "@/lib/ids";
import { DEFAULT_BOOKING_RULES, normalizeBookingRules } from "./slots";
import type { BookingDateOverride, BookingRules } from "./types";
import { parseBookingTimeRanges } from "./utils";

type Db = ReturnType<typeof getDb>;

/** Thrown when rules or date overrides are saved before the migration that adds their tables. */
export class BookingAvailabilityUnavailableError extends Error {
	constructor() {
		super("Aplica la migración pendiente de la base de datos (Administración → Resumen) antes de cambiar la disponibilidad de reservas.");
	}
}

export async function getBookingEventRules(db: Db, eventId: string): Promise<BookingRules> {
	try {
		const [row] = await db.select().from(bookingEventRules).where(eq(bookingEventRules.eventId, eventId)).limit(1);
		return row ? normalizeBookingRules(row) : DEFAULT_BOOKING_RULES;
	} catch (error) {
		if (isMissingTableError(error)) return DEFAULT_BOOKING_RULES;
		throw error;
	}
}

export async function getBookingDateOverrides(db: Db, eventId: string): Promise<BookingDateOverride[]> {
	try {
		const rows = await db.select().from(bookingDateOverrides).where(eq(bookingDateOverrides.eventId, eventId));
		return rows.map((row) => ({ id: row.id, date: row.date, timeRanges: parseBookingTimeRanges(row.timeRanges) })).sort((a, b) => a.date.localeCompare(b.date));
	} catch (error) {
		if (isMissingTableError(error)) return [];
		throw error;
	}
}

function isDefaultRules(rules: BookingRules): boolean {
	return rules.bufferBeforeMinutes === DEFAULT_BOOKING_RULES.bufferBeforeMinutes
		&& rules.bufferAfterMinutes === DEFAULT_BOOKING_RULES.bufferAfterMinutes
		&& rules.minNoticeMinutes === DEFAULT_BOOKING_RULES.minNoticeMinutes
		&& rules.maxDaysAhead === DEFAULT_BOOKING_RULES.maxDaysAhead
		&& rules.maxPerDay === DEFAULT_BOOKING_RULES.maxPerDay
		&& rules.capacityPerSlot === DEFAULT_BOOKING_RULES.capacityPerSlot
		&& rules.availabilityMode === DEFAULT_BOOKING_RULES.availabilityMode;
}

export async function saveBookingEventRules(db: Db, eventId: string, rules: BookingRules): Promise<void> {
	const normalized = normalizeBookingRules(rules);
	const values = { ...normalized, updatedAt: new Date() };
	try {
		await db.insert(bookingEventRules).values({ eventId, ...values }).onConflictDoUpdate({ target: bookingEventRules.eventId, set: values });
	} catch (error) {
		if (!isMissingTableError(error)) throw error;
		// Before the migration, saving an event that still uses the defaults must keep working.
		if (isDefaultRules(normalized)) return;
		throw new BookingAvailabilityUnavailableError();
	}
}

export async function saveBookingDateOverrides(db: Db, eventId: string, overrides: BookingDateOverride[]): Promise<void> {
	try {
		await db.delete(bookingDateOverrides).where(eq(bookingDateOverrides.eventId, eventId));
		if (overrides.length) {
			await db.insert(bookingDateOverrides).values(overrides.map((override) => ({
				id: override.id ?? newId("bdo"),
				eventId,
				date: override.date,
				timeRanges: JSON.stringify(override.timeRanges),
			})));
		}
	} catch (error) {
		if (!isMissingTableError(error)) throw error;
		// An event without overrides needs no table; only a real override requires the migration.
		if (!overrides.length) return;
		throw new BookingAvailabilityUnavailableError();
	}
}

/** Adds the event's rules and date overrides, using defaults when their tables do not exist yet. */
export async function withBookingSettings<T extends { id: string }>(db: Db, events: T[]): Promise<(T & { rules: BookingRules; dateOverrides: BookingDateOverride[] })[]> {
	return Promise.all(events.map(async (event) => ({
		...event,
		rules: await getBookingEventRules(db, event.id),
		dateOverrides: await getBookingDateOverrides(db, event.id),
	})));
}
