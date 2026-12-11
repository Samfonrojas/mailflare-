const MARKER_PREFIX = "mailflare-booking:";

/** A line put in a booked calendar event so max-per-day can recognise bookings of a specific event. */
export function bookingMarker(eventId: string): string {
	return `${MARKER_PREFIX}${eventId}`;
}

export function bookingEventIdFromDescription(description: string | null | undefined): string | null {
	const match = /(?:^|\n)mailflare-booking:([A-Za-z0-9_-]+)/.exec(description ?? "");
	return match?.[1] ?? null;
}

/**
 * Devuelve el id del evento de reserva desde el vínculo interno (`invite_message_id`) o, si no está, desde el
 * marcador heredado que se escribía en la descripción. Así no se pierden las reservas antiguas.
 */
export function bookingEventIdFromRow(event: { description?: string | null; inviteMessageId?: string | null }): string | null {
	const internal = event.inviteMessageId ? bookingEventIdFromDescription(event.inviteMessageId) : null;
	return internal ?? bookingEventIdFromDescription(event.description);
}

/**
 * Which booking event a calendar row came from. New rows carry the internal link; rows created before it fall back
 * to the old title/description shape (in English and in Spanish).
 */
export function calendarEventBookingId(event: { title: string; description: string | null; inviteMessageId?: string | null }, bookingEvent: { id: string; name: string }): string | null {
	const marked = bookingEventIdFromRow(event);
	if (marked) return marked;
	if (event.title.startsWith(`${bookingEvent.name} con `) && (event.description ?? "").startsWith("Reservado por ")) return bookingEvent.id;
	return event.title.startsWith(`${bookingEvent.name} with `) && (event.description ?? "").startsWith("Booked by ") ? bookingEvent.id : null;
}
