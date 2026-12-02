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
 * Which booking event a calendar row came from. New rows carry the marker; rows created before it fall back to the
 * title/description shape `createBookedCalendarEvents` has always written.
 */
export function calendarEventBookingId(event: { title: string; description: string | null }, bookingEvent: { id: string; name: string }): string | null {
	const marked = bookingEventIdFromDescription(event.description);
	if (marked) return marked;
	return event.title.startsWith(`${bookingEvent.name} with `) && (event.description ?? "").startsWith("Booked by ") ? bookingEvent.id : null;
}
