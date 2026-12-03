import { isValidTimeZone } from "@/lib/time/utils";
import type { BookingBlock } from "./types";
import { parseBookingWeekdays, timeToMinutes } from "./utils";

const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;

export function isValidBookingDate(value: string): boolean {
	if (!datePattern.test(value)) return false;
	const date = new Date(`${value}T00:00:00Z`);
	return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export type BookingBlockInput = {
	label: string;
	timeZone: string;
	startDate: string;
	endDate: string | null;
	allDay: boolean;
	startTime: string | null;
	endTime: string | null;
	repeat: BookingBlock["repeat"];
	weekdays: number[];
	nth?: number;
};

function daysInMonth(date: string): number {
	return new Date(Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)), 0)).getUTCDate();
}

/** Whether a date is the nth chosen weekday of its month; -1 means the last one. */
export function nthWeekdayMatches(date: string, weekday: number, nth: number | undefined): boolean {
	if (!nth || new Date(`${date}T00:00:00Z`).getUTCDay() !== weekday) return false;
	const day = Number(date.slice(-2));
	return nth === -1 ? day + 7 > daysInMonth(date) : Math.floor((day - 1) / 7) + 1 === nth;
}

export function bookingBlockAppliesOnDate(block: Pick<BookingBlock, "startDate" | "endDate" | "repeat" | "weekdays" | "nth">, date: string): boolean {
	if (date < block.startDate || (block.endDate && date > block.endDate)) return false;
	const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
	if (block.repeat === "weekly" && !block.weekdays.includes(weekday)) return false;
	if (block.repeat === "monthly-nth" && (block.weekdays.length !== 1 || !nthWeekdayMatches(date, block.weekdays[0], block.nth))) return false;
	return true;
}

/** A legacy row holds a plain weekday array; a monthly block also stores its occurrence in that column. */
export function parseBookingBlockWeekdays(value: string): { weekdays: number[]; nth?: number } {
	let parsed: unknown;
	try { parsed = JSON.parse(value); } catch { return { weekdays: [] }; }
	if (Array.isArray(parsed)) return { weekdays: parseBookingWeekdays(value) };
	if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
		const stored = parsed as Record<string, unknown>;
		const weekdays = Array.isArray(stored.weekdays) ? parseBookingWeekdays(JSON.stringify(stored.weekdays)) : [];
		const nth = typeof stored.nth === "number" && (stored.nth === -1 || (Number.isInteger(stored.nth) && stored.nth >= 1 && stored.nth <= 5)) ? stored.nth : undefined;
		return { weekdays, nth };
	}
	return { weekdays: [] };
}

export function serializeBookingBlockWeekdays(weekdays: number[], nth?: number): string {
	return nth === undefined ? JSON.stringify(weekdays) : JSON.stringify({ weekdays, nth });
}

/** Strict input for a time-off block. A repeating block may be open-ended (null end date); a one-off block ends at least on its start date. */
export function parseBookingBlockInput(value: unknown): BookingBlockInput | null {
	if (!value || typeof value !== "object") return null;
	const input = value as Record<string, unknown>;
	const label = typeof input.label === "string" ? input.label.trim() : "";
	const timeZone = typeof input.timeZone === "string" && input.timeZone ? input.timeZone : "UTC";
	const startDate = typeof input.startDate === "string" ? input.startDate : "";
	const repeat = input.repeat === "weekly" ? "weekly" : input.repeat === "monthly-nth" ? "monthly-nth" : input.repeat === "none" || input.repeat === undefined ? "none" : null;
	const allDay = input.allDay === undefined ? true : input.allDay;
	if (label.length > 120 || !isValidTimeZone(timeZone) || !isValidBookingDate(startDate) || !repeat || typeof allDay !== "boolean") return null;

	const rawEnd = input.endDate;
	let endDate: string | null;
	if (rawEnd === undefined || rawEnd === null || rawEnd === "") endDate = repeat === "none" ? startDate : null;
	else if (typeof rawEnd === "string" && isValidBookingDate(rawEnd) && rawEnd >= startDate) endDate = rawEnd;
	else return null;
	if (repeat === "none" && !endDate) return null;

	let startTime: string | null = null;
	let endTime: string | null = null;
	if (!allDay) {
		if (typeof input.startTime !== "string" || typeof input.endTime !== "string" || !timePattern.test(input.startTime) || !timePattern.test(input.endTime) || timeToMinutes(input.endTime) <= timeToMinutes(input.startTime)) return null;
		startTime = input.startTime;
		endTime = input.endTime;
	}

	let nth: number | undefined;
	if (repeat === "monthly-nth") {
		if (input.nth !== -1 && (!Number.isInteger(input.nth) || (input.nth as number) < 1 || (input.nth as number) > 5)) return null;
		nth = input.nth as number;
	}

	let weekdays: number[] = [];
	if (repeat === "weekly" || repeat === "monthly-nth") {
		if (!Array.isArray(input.weekdays) || input.weekdays.length === 0 || (repeat === "monthly-nth" && input.weekdays.length !== 1)) return null;
		weekdays = parseBookingWeekdays(JSON.stringify(input.weekdays));
		if (weekdays.length !== new Set(input.weekdays).size || input.weekdays.some((day) => !Number.isInteger(day) || day < 0 || day > 6)) return null;
		weekdays.sort((a, b) => a - b);
	}

	return { label, timeZone, startDate, endDate, allDay, startTime, endTime, repeat, weekdays, nth };
}
