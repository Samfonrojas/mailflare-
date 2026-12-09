export type BookingEventInput = {
	name: string;
	slug: string;
	description: string;
	color: string;
	hostIds: string[];
	durationMinutes: number;
	location: string;
	weekdays: number[];
	startTime: string;
	endTime: string;
	timeRanges: BookingTimeRange[];
	timeZone: string;
	enabled: boolean;
};

export type BookingTimeRange = { startTime: string; endTime: string };

/** Per-weekday replacement for the base timeRanges; a present but empty list closes that weekday. */
export type BookingWeekdayRanges = Record<number, BookingTimeRange[]>;

export type BookingEventRecord = BookingEventInput & {
	id: string;
	userId: string;
	weekdayRanges?: BookingWeekdayRanges;
};

export type BookingAvailabilityMode = "weekly" | "explicit";

/** Per-event booking limits; a missing database row means DEFAULT_BOOKING_RULES. */
export type BookingRules = {
	bufferBeforeMinutes: number;
	bufferAfterMinutes: number;
	minNoticeMinutes: number;
	maxDaysAhead: number;
	maxPerDay: number | null;
	/** How many guests may take the same time on this event; 1 keeps the historical single booking. */
	capacityPerSlot: number;
	availabilityMode: BookingAvailabilityMode;
};

/** One date whose hours replace the event's weekly ranges; an empty list closes the date. */
export type BookingDateOverride = {
	id?: string;
	date: string;
	timeRanges: BookingTimeRange[];
};

/** A host's time off. Hourly blocks use startTime/endTime in timeZone; all-day blocks span local midnights. */
export type BookingBlock = {
	id?: string;
	userId?: string;
	label?: string;
	timeZone: string;
	startDate: string;
	endDate: string | null;
	allDay: boolean;
	startTime: string | null;
	endTime: string | null;
	repeat: "none" | "weekly" | "monthly-nth";
	weekdays: number[];
	/** For monthly-nth, 1–5 or -1 for the last such weekday of the month. */
	nth?: number;
};

export type BookingBusyInterval = {
	startsAt: Date;
	endsAt: Date;
	hostId?: string;
	bookingEventId?: string | null;
	/** People in a shared booking event; missing means one for events created before group bookings. */
	attendeeCount?: number;
};

export type BookingSlot = { startsAt: string; endsAt: string; localDate: string; time: string; remaining: number; capacity: number };

export type ExistingCalendarEvent = typeof import("@/db/schema").calendarEvents.$inferSelect;
