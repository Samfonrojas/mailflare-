import { isValidTimeZone } from "@/lib/time/utils";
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
	repeat: "none" | "weekly";
	weekdays: number[];
};

/** Strict input for a time-off block. A weekly block may be open-ended (null end date); other blocks end at least on their start date. */
export function parseBookingBlockInput(value: unknown): BookingBlockInput | null {
	if (!value || typeof value !== "object") return null;
	const input = value as Record<string, unknown>;
	const label = typeof input.label === "string" ? input.label.trim() : "";
	const timeZone = typeof input.timeZone === "string" && input.timeZone ? input.timeZone : "UTC";
	const startDate = typeof input.startDate === "string" ? input.startDate : "";
	const repeat = input.repeat === "weekly" ? "weekly" : input.repeat === "none" || input.repeat === undefined ? "none" : null;
	const allDay = input.allDay === undefined ? true : input.allDay;
	if (label.length > 120 || !isValidTimeZone(timeZone) || !isValidBookingDate(startDate) || !repeat || typeof allDay !== "boolean") return null;

	const rawEnd = input.endDate;
	let endDate: string | null;
	if (rawEnd === undefined || rawEnd === null || rawEnd === "") endDate = repeat === "weekly" ? null : startDate;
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

	let weekdays: number[] = [];
	if (repeat === "weekly") {
		if (!Array.isArray(input.weekdays) || input.weekdays.length === 0) return null;
		weekdays = parseBookingWeekdays(JSON.stringify(input.weekdays));
		if (weekdays.length !== new Set(input.weekdays).size || input.weekdays.some((day) => !Number.isInteger(day) || day < 0 || day > 6)) return null;
		weekdays.sort((a, b) => a - b);
	}

	return { label, timeZone, startDate, endDate, allDay, startTime, endTime, repeat, weekdays };
}
