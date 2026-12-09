import type { BookingAvailabilityMode, BookingDateOverride, BookingRules, BookingTimeRange } from "./types";
import { isValidBookingDate } from "./blocks-utils";
import { timeToMinutes } from "./utils";

const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;
const RULE_KEYS = ["bufferBeforeMinutes", "bufferAfterMinutes", "minNoticeMinutes", "maxDaysAhead", "maxPerDay", "availabilityMode"] as const;

function integerIn(value: unknown, min: number, max: number, fallback: number): number | null {
	if (value === undefined) return fallback;
	return Number.isInteger(value) && (value as number) >= min && (value as number) <= max ? (value as number) : null;
}

/** Seats per slot on an event; absent means the historical single seat. Null marks an invalid request. */
export function parseBookingCapacityInput(value: unknown): number | null {
	if (value === undefined || value === null || value === "") return 1;
	return Number.isInteger(value) && (value as number) >= 1 && (value as number) <= 100 ? value as number : null;
}

/** Rule fields from an event request; undefined when the request leaves them out, null when one is invalid. */
export function parseBookingRulesInput(value: unknown): BookingRules | null | undefined {
	if (!value || typeof value !== "object") return undefined;
	const input = value as Record<string, unknown>;
	if (!RULE_KEYS.some((key) => input[key] !== undefined)) return undefined;
	const bufferBeforeMinutes = integerIn(input.bufferBeforeMinutes, 0, 240, 0);
	const bufferAfterMinutes = integerIn(input.bufferAfterMinutes, 0, 240, 0);
	const minNoticeMinutes = integerIn(input.minNoticeMinutes, 0, 10080, 60);
	const maxDaysAhead = integerIn(input.maxDaysAhead, 1, 365, 14);
	if (bufferBeforeMinutes === null || bufferAfterMinutes === null || minNoticeMinutes === null || maxDaysAhead === null) return null;
	let maxPerDay: number | null = null;
	if (input.maxPerDay !== undefined && input.maxPerDay !== null && input.maxPerDay !== "" && input.maxPerDay !== 0) {
		if (!Number.isInteger(input.maxPerDay) || (input.maxPerDay as number) < 1 || (input.maxPerDay as number) > 100) return null;
		maxPerDay = input.maxPerDay as number;
	}
	let availabilityMode: BookingAvailabilityMode = "weekly";
	if (input.availabilityMode !== undefined) {
		if (input.availabilityMode !== "weekly" && input.availabilityMode !== "explicit") return null;
		availabilityMode = input.availabilityMode;
	}
	return { bufferBeforeMinutes, bufferAfterMinutes, minNoticeMinutes, maxDaysAhead, maxPerDay, availabilityMode };
}

function parseRanges(value: unknown): BookingTimeRange[] | null {
	if (!Array.isArray(value) || value.length > 12) return null;
	const ranges: BookingTimeRange[] = [];
	for (const range of value) {
		if (!range || typeof range !== "object") return null;
		const { startTime, endTime } = range as Record<string, unknown>;
		if (typeof startTime !== "string" || typeof endTime !== "string" || !timePattern.test(startTime) || !timePattern.test(endTime)
			|| timeToMinutes(startTime) % 15 !== 0 || timeToMinutes(endTime) % 15 !== 0 || timeToMinutes(endTime) <= timeToMinutes(startTime)) return null;
		ranges.push({ startTime, endTime });
	}
	ranges.sort((a, b) => a.startTime.localeCompare(b.startTime));
	if (ranges.some((range, index) => index > 0 && range.startTime < ranges[index - 1].endTime)) return null;
	return ranges;
}

/** Date overrides from an event request; undefined keeps the saved ones, an empty array clears them. */
export function parseBookingDateOverridesInput(value: unknown): BookingDateOverride[] | null | undefined {
	if (value === undefined) return undefined;
	if (!Array.isArray(value) || value.length > 366) return null;
	const seen = new Set<string>();
	const overrides: BookingDateOverride[] = [];
	for (const item of value) {
		if (!item || typeof item !== "object") return null;
		const { date, timeRanges } = item as Record<string, unknown>;
		if (typeof date !== "string" || !isValidBookingDate(date) || seen.has(date)) return null;
		const ranges = parseRanges(timeRanges ?? []);
		if (!ranges) return null;
		seen.add(date);
		overrides.push({ date, timeRanges: ranges });
	}
	return overrides.sort((a, b) => a.date.localeCompare(b.date));
}
