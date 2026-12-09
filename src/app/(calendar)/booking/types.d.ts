import type { BookingAvailabilityMode, BookingDateOverride, BookingRules, BookingTimeRange, BookingWeekdayRanges } from "@/lib/booking/types";

export type BookingEvent = {
	id: string;
	userId: string;
	name: string;
	slug: string;
	description: string;
	color: string;
	hostIds: string;
	durationMinutes: number;
	location: string;
	weekdays: string;
	startTime: string;
	endTime: string;
	timeRanges: string;
	capacity?: number;
	timeZone: string;
	enabled: boolean;
	/** The event's own guest confirmation; empty uses the built-in text. */
	confirmationSubject?: string;
	confirmationBody?: string;
	rules?: BookingRules;
	dateOverrides?: BookingDateOverride[];
	isTemplate?: true;
};

export type BookingForm = {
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
	weekdayRanges: BookingWeekdayRanges;
	capacity: number;
	timeZone: string;
	enabled: boolean;
	confirmationSubject: string;
	confirmationBody: string;
	bufferBeforeMinutes: number;
	bufferAfterMinutes: number;
	minNoticeMinutes: number;
	maxDaysAhead: number;
	maxPerDay: number | null;
	availabilityMode: BookingAvailabilityMode;
	dateOverrides: BookingDateOverride[];
};

export type BookingHost = { id: string; name: string; email: string; hasAvatar?: boolean };

export type BookingHostAvatarProps = { host: BookingHost; currentUserId: string; size?: "small" | "medium" };

export type BookingHostMatch = { host: BookingHost | null; error: string };

export type BookingEditorSection = "event" | "duration" | "location" | "availability" | "rules" | "overrides" | "calendar" | "host" | "confirmation" | null;
