import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { bookingBlocks } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth/cookies";
import { hasValidSessionMutationOrigin } from "@/lib/auth/origin";
import { toBookingBlock } from "@/lib/booking/blocks";
import { parseBookingBlockInput, serializeBookingBlockWeekdays } from "@/lib/booking/blocks-utils";
import { getEnv } from "@/lib/cloudflare";
import { calendarAccessError } from "@/lib/calendar/api-auth";
import { isMissingTableError } from "@/lib/database-errors";
import type { BookingBlockRouteContext } from "../types";

async function ownedBlock(request: Request, context: BookingBlockRouteContext) {
	const env = getEnv();
	const user = await getCurrentUser(env, request);
	if (!user) return { error: NextResponse.json({ error: "No autorizado" }, { status: 401 }) };
	const denied = calendarAccessError(user);
	if (denied) return { error: denied };
	if (!hasValidSessionMutationOrigin(request)) return { error: NextResponse.json({ error: "Origen no válido" }, { status: 403 }) };
	const { blockId } = await context.params;
	return { env, user, blockId };
}

export async function PATCH(request: Request, context: BookingBlockRouteContext) {
	const owned = await ownedBlock(request, context);
	if (owned.error) return owned.error;
	const input = parseBookingBlockInput(await request.json().catch(() => null));
	if (!input) return NextResponse.json({ error: "Revisa las fechas, horas y repetición de este tiempo libre." }, { status: 400 });
	try {
		const [block] = await getDb(owned.env).update(bookingBlocks).set({
			label: input.label,
			timeZone: input.timeZone,
			startDate: input.startDate,
			endDate: input.endDate,
			allDay: input.allDay,
			startTime: input.startTime,
			endTime: input.endTime,
			repeat: input.repeat,
			weekdays: serializeBookingBlockWeekdays(input.weekdays, input.nth),
			updatedAt: new Date(),
		}).where(and(eq(bookingBlocks.id, owned.blockId), eq(bookingBlocks.userId, owned.user.id))).returning();
		return block ? NextResponse.json({ block: toBookingBlock(block) }) : NextResponse.json({ error: "Tiempo libre no encontrado" }, { status: 404 });
	} catch (error) {
		if (isMissingTableError(error)) return NextResponse.json({ error: "Aplica la migración pendiente de la base de datos (Administración → Resumen) antes de guardar el tiempo libre." }, { status: 409 });
		throw error;
	}
}

export async function DELETE(request: Request, context: BookingBlockRouteContext) {
	const owned = await ownedBlock(request, context);
	if (owned.error) return owned.error;
	try {
		const [block] = await getDb(owned.env).delete(bookingBlocks).where(and(eq(bookingBlocks.id, owned.blockId), eq(bookingBlocks.userId, owned.user.id))).returning();
		return block ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Tiempo libre no encontrado" }, { status: 404 });
	} catch (error) {
		if (isMissingTableError(error)) return NextResponse.json({ error: "Aplica la migración pendiente de la base de datos (Administración → Resumen) antes de eliminar el tiempo libre." }, { status: 409 });
		throw error;
	}
}
