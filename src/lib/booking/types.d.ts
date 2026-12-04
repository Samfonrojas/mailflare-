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

export type BookingEventRecord = BookingEventInput & {
	id: string;
	userId: string;
};

export type BookingAvailabilityMode = "weekly" | "explicit";

/** Per-event booking limits; a missing database row means DEFAULT_BOOKING_RULES. */
export type BookingRules = {
	bufferBeforeMinutes: number;
	bufferAfterMinutes: number;
	minNoticeMinutes: number;
	maxDaysAhead: number;
	maxPerDay: number | null;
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
	repeat: "none" | "weekly";
	weekdays: number[];
};

export type BookingBusyInterval = {
	startsAt: Date;
	endsAt: Date;
	hostId?: string;
	bookingEventId?: string | null;
};

export type BookingSlot = { startsAt: string; endsAt: string; localDate: string; time: string };

export type ExistingCalendarEvent = typeof import("@/db/schema").calendarEvents.$inferSelect;
