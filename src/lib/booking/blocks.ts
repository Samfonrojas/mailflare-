import { and, eq, inArray } from "drizzle-orm";
import type { getDb } from "@/db";
import { bookingBlocks } from "@/db/schema";
import { isMissingTableError } from "@/lib/database-errors";
import type { BookingBlock } from "./types";
import { parseBookingBlockWeekdays } from "./blocks-utils";

type Db = ReturnType<typeof getDb>;

export type BookingBlockRecord = BookingBlock & { id: string; userId: string; label: string };

export function toBookingBlock(row: typeof bookingBlocks.$inferSelect): BookingBlockRecord {
	return {
		id: row.id,
		userId: row.userId,
		label: row.label,
		timeZone: row.timeZone,
		startDate: row.startDate,
		endDate: row.endDate,
		allDay: row.allDay,
		startTime: row.startTime,
		endTime: row.endTime,
		repeat: row.repeat,
		...parseBookingBlockWeekdays(row.weekdays),
	};
}

export async function getBookingBlocksForHosts(db: Db, hostIds: string[]): Promise<BookingBlockRecord[]> {
	if (!hostIds.length) return [];
	try {
		const rows = await db.select().from(bookingBlocks).where(inArray(bookingBlocks.userId, hostIds));
		return rows.map(toBookingBlock).sort((a, b) => a.startDate.localeCompare(b.startDate));
	} catch (error) {
		if (isMissingTableError(error)) return [];
		throw error;
	}
}

export async function getBookingBlocksForUser(db: Db, userId: string): Promise<BookingBlockRecord[]> {
	return getBookingBlocksForHosts(db, [userId]);
}

export async function deleteOwnBookingBlock(db: Db, userId: string, blockId: string): Promise<boolean> {
	const [deleted] = await db.delete(bookingBlocks).where(and(eq(bookingBlocks.id, blockId), eq(bookingBlocks.userId, userId))).returning();
	return !!deleted;
}
