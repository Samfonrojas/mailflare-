import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { bookingBlocks, bookingEvents } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth/cookies";
import { hasValidSessionMutationOrigin } from "@/lib/auth/origin";
import { getBookingBlocksForHosts, toBookingBlock } from "@/lib/booking/blocks";
import { parseBookingBlockInput, serializeBookingBlockWeekdays } from "@/lib/booking/blocks-utils";
import { parseBookingHostIds } from "@/lib/booking/hosts";
import { getEnv } from "@/lib/cloudflare";
import { calendarAccessError } from "@/lib/calendar/api-auth";
import { isMissingTableError } from "@/lib/database-errors";
import { newId } from "@/lib/ids";

export async function GET(request: Request) {
	const env = getEnv();
	const user = await getCurrentUser(env, request);
	if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
	const denied = calendarAccessError(user);
	if (denied) return denied;
	const db = getDb(env);
	const eventId = new URL(request.url).searchParams.get("eventId");
	let hostIds = [user.id];
	if (eventId) {
		const [event] = await db.select({ id: bookingEvents.id, userId: bookingEvents.userId, hostIds: bookingEvents.hostIds }).from(bookingEvents).where(and(eq(bookingEvents.id, eventId), eq(bookingEvents.userId, user.id))).limit(1);
		if (!event) return NextResponse.json({ error: "Evento de reserva no encontrado" }, { status: 404 });
		hostIds = parseBookingHostIds(event.hostIds, event.userId);
	}
	const blocks = await getBookingBlocksForHosts(db, hostIds);
	return NextResponse.json({ blocks, currentUserId: user.id });
}

export async function POST(request: Request) {
	const env = getEnv();
	const user = await getCurrentUser(env, request);
	if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
	const denied = calendarAccessError(user);
	if (denied) return denied;
	if (!hasValidSessionMutationOrigin(request)) return NextResponse.json({ error: "Origen no válido" }, { status: 403 });
	const input = parseBookingBlockInput(await request.json().catch(() => null));
	if (!input) return NextResponse.json({ error: "Revisa las fechas, horas y repetición de este tiempo libre." }, { status: 400 });
	try {
		const [block] = await getDb(env).insert(bookingBlocks).values({
			id: newId("blk"),
			userId: user.id,
			label: input.label,
			timeZone: input.timeZone,
			startDate: input.startDate,
			endDate: input.endDate,
			allDay: input.allDay,
			startTime: input.startTime,
			endTime: input.endTime,
			repeat: input.repeat,
			weekdays: serializeBookingBlockWeekdays(input.weekdays, input.nth),
		}).returning();
		return NextResponse.json({ block: toBookingBlock(block) });
	} catch (error) {
		if (isMissingTableError(error)) return NextResponse.json({ error: "Aplica la migración pendiente de la base de datos (Administración → Resumen) antes de guardar el tiempo libre." }, { status: 409 });
		throw error;
	}
}
