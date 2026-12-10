import { and, eq } from "drizzle-orm";
import { isUniqueConstraintError } from "@/lib/database-errors";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { bookingEvents } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth/cookies";
import { hasValidSessionMutationOrigin } from "@/lib/auth/origin";
import { parseBookingEventInput, parseBookingWeekdayRangesInput, serializeBookingWeeklyRanges } from "@/lib/booking/utils";
import { getEnv } from "@/lib/cloudflare";
import { calendarAccessError } from "@/lib/calendar/api-auth";
import type { BookingEventRouteContext } from "./types";
import { validBookingHostIds } from "@/lib/booking/hosts";
import { getLicenseEntitlements } from "@/lib/licenses/service";
import { ConfirmationTemplatesUnavailableError, saveConfirmationTemplate, withConfirmationTemplates } from "@/lib/booking/confirmation-templates";
import { parseConfirmationTemplateInput } from "@/lib/booking/confirmation-utils";
import { BookingAvailabilityUnavailableError, saveBookingDateOverrides, saveBookingEventRules, withBookingSettings } from "@/lib/booking/rules";
import { parseBookingDateOverridesInput, parseBookingRulesInput } from "@/lib/booking/rules-utils";

export async function PATCH(request: Request, { params }: BookingEventRouteContext) {
	const env = getEnv();
	const user = await getCurrentUser(env, request);
	if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
	const denied = calendarAccessError(user);
	if (denied) return denied;
	if (!hasValidSessionMutationOrigin(request)) return NextResponse.json({ error: "Origen no válido" }, { status: 403 });
	const body = await request.json().catch(() => null);
	const input = parseBookingEventInput(body);
	if (!input) return NextResponse.json({ error: "Introduce detalles de reserva y disponibilidad válidos." }, { status: 400 });
	const weekdayRanges = parseBookingWeekdayRangesInput((body as Record<string, unknown> | null)?.weekdayRanges, input.durationMinutes);
	if (weekdayRanges === null) return NextResponse.json({ error: "Revisa los horarios de reserva por día." }, { status: 400 });
	const confirmation = parseConfirmationTemplateInput(body);
	if (confirmation === null) return NextResponse.json({ error: "Revisa el asunto y el mensaje del correo de confirmación." }, { status: 400 });
	const rules = parseBookingRulesInput(body);
	const dateOverrides = parseBookingDateOverridesInput((body as Record<string, unknown> | null)?.dateOverrides);
	if (rules === null || dateOverrides === null) return NextResponse.json({ error: "Revisa las reglas de reserva y los cambios por fecha." }, { status: 400 });
	const { eventId } = await params;
	const db = getDb(env);
	const canManageHosts = user.role === "admin" && (await getLicenseEntitlements(env)).canShareMailboxes;
	const hostIds = await validBookingHostIds(db, user.id, input.hostIds, canManageHosts);
	if (!hostIds) return NextResponse.json({ error: "Elige usuarios de la lista de anfitriones." }, { status: 400 });
	const [taken] = await db.select({ id: bookingEvents.id }).from(bookingEvents).where(and(eq(bookingEvents.userId, user.id), eq(bookingEvents.slug, input.slug))).limit(1);
	if (taken && taken.id !== eventId) return NextResponse.json({ error: "Este enlace de evento ya está en uso." }, { status: 409 });
	try {
		const [event] = await db.update(bookingEvents).set({ ...input, hostIds: JSON.stringify(hostIds), weekdays: JSON.stringify(input.weekdays), timeRanges: serializeBookingWeeklyRanges(input.timeRanges, weekdayRanges), updatedAt: new Date() }).where(and(eq(bookingEvents.id, eventId), eq(bookingEvents.userId, user.id))).returning();
		if (!event) return NextResponse.json({ error: "Evento de reserva no encontrado" }, { status: 404 });
		if (confirmation) await saveConfirmationTemplate(db, event.id, confirmation);
		if (rules) await saveBookingEventRules(db, event.id, rules);
		if (dateOverrides) await saveBookingDateOverrides(db, event.id, dateOverrides);
		const [saved] = await withBookingSettings(db, await withConfirmationTemplates(db, [event]));
		return NextResponse.json({ event: saved });
	} catch (error) {
		if (isUniqueConstraintError(error)) return NextResponse.json({ error: "Este enlace de evento ya está en uso." }, { status: 409 });
		if (error instanceof ConfirmationTemplatesUnavailableError || error instanceof BookingAvailabilityUnavailableError) return NextResponse.json({ error: error.message }, { status: 409 });
		throw error;
	}
}

export async function DELETE(request: Request, { params }: BookingEventRouteContext) {
	const env = getEnv();
	const user = await getCurrentUser(env, request);
	if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
	const denied = calendarAccessError(user);
	if (denied) return denied;
	if (!hasValidSessionMutationOrigin(request)) return NextResponse.json({ error: "Origen no válido" }, { status: 403 });
	const { eventId } = await params;
	const [event] = await getDb(env).delete(bookingEvents).where(and(eq(bookingEvents.id, eventId), eq(bookingEvents.userId, user.id))).returning();
	return event ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Evento de reserva no encontrado" }, { status: 404 });
}
