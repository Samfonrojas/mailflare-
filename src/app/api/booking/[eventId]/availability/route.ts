import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { bookingEvents } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth/cookies";
import { availableBookingSlots } from "@/lib/booking/availability";
import { parseBookingHostIds } from "@/lib/booking/hosts";
import { parseBookingTimeRanges, parseBookingWeekdayRanges, parseBookingWeekdays } from "@/lib/booking/utils";
import type { BookingEventRecord } from "@/lib/booking/types";
import { getEnv } from "@/lib/cloudflare";
import { calendarAccessError } from "@/lib/calendar/api-auth";
import type { BookingEventRouteContext } from "../types";

export async function GET(request: Request, { params }: BookingEventRouteContext) {
	const env = getEnv();
	const user = await getCurrentUser(env, request);
	if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
	const denied = calendarAccessError(user);
	if (denied) return denied;
	const { eventId } = await params;
	const [event] = await getDb(env).select().from(bookingEvents).where(and(eq(bookingEvents.id, eventId), eq(bookingEvents.userId, user.id))).limit(1);
	if (!event) return NextResponse.json({ error: "Evento de reserva no encontrado" }, { status: 404 });
	const record = {
		...event,
		hostIds: parseBookingHostIds(event.hostIds, event.userId),
		weekdays: parseBookingWeekdays(event.weekdays),
		timeRanges: parseBookingTimeRanges(event.timeRanges, { startTime: event.startTime, endTime: event.endTime }),
		weekdayRanges: parseBookingWeekdayRanges(event.timeRanges),
	} as BookingEventRecord;
	const slots = await availableBookingSlots(env, record);
	return NextResponse.json({ slots });
}
