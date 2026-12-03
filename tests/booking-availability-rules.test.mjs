import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import test, { after } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const directory = mkdtempSync(join(root, "node_modules", "mailflare-booking-rules-"));
after(() => rmSync(directory, { recursive: true, force: true }));
await build({
	stdin: {
		contents: `
			export { SqliteDatabase } from "./server/runtime/sqlite-database.ts";
			export { applyMigrations } from "./server/runtime/migrate.ts";
			export { createBookedCalendarEvents } from "./src/lib/booking/create.ts";
			export { computeBookingSlots } from "./src/lib/booking/slots.ts";
			export { availableBookingSlots } from "./src/lib/booking/availability.ts";
			export { parseBookingEventInput, parseBookingWeekdayRangesInput, parseBookingWeeklyRanges, serializeBookingWeeklyRanges } from "./src/lib/booking/utils.ts";
			export { parseBookingBlockInput, parseBookingBlockWeekdays, serializeBookingBlockWeekdays } from "./src/lib/booking/blocks-utils.ts";
		`,
		resolveDir: root,
		sourcefile: "booking-availability-rules-entry.ts",
	},
	outfile: join(directory, "entry.mjs"),
	bundle: true,
	platform: "node",
	format: "esm",
	target: "node24",
	tsconfig: join(root, "tsconfig.json"),
	packages: "external",
	logLevel: "silent",
});
const { SqliteDatabase, applyMigrations, createBookedCalendarEvents, computeBookingSlots, availableBookingSlots, parseBookingEventInput, parseBookingWeekdayRangesInput, parseBookingWeeklyRanges, serializeBookingWeeklyRanges, parseBookingBlockInput, parseBookingBlockWeekdays, serializeBookingBlockWeekdays } = await import(pathToFileURL(join(directory, "entry.mjs")).href);

const NOW = new Date("2030-01-07T00:00:00Z");

function bookingEvent(overrides = {}) {
	return {
		id: "evt1",
		userId: "host",
		hostIds: ["host"],
		name: "Intro",
		slug: "intro",
		description: "",
		color: "#2563eb",
		durationMinutes: 60,
		location: "",
		weekdays: [1, 2, 3, 4, 5],
		startTime: "09:00",
		endTime: "17:00",
		timeRanges: [{ startTime: "09:00", endTime: "17:00" }],
		timeZone: "UTC",
		enabled: true,
		...overrides,
	};
}

function slots({ event = {}, rules, overrides, blocks, busy, now = NOW } = {}) {
	return computeBookingSlots({ event: bookingEvent(event), rules, overrides, blocks, busy, now });
}

function timesOn(list, date) {
	return list.filter((slot) => slot.localDate === date).map((slot) => slot.time);
}

function block(overrides = {}) {
	return { timeZone: "UTC", startDate: "2030-01-07", endDate: "2030-01-07", allDay: true, startTime: null, endTime: null, repeat: "none", weekdays: [], ...overrides };
}

test("with no extra rows the default slot list is unchanged", () => {
	const list = slots();
	assert.equal(list[0].startsAt, "2030-01-07T09:00:00.000Z");
	assert.equal(list[0].endsAt, "2030-01-07T10:00:00.000Z");
	const day = timesOn(list, "2030-01-07");
	assert.equal(day.length, 29);
	assert.equal(day[0], "09:00");
	assert.equal(day.at(-1), "16:00");
});

test("an all-day block removes every slot on its dates", () => {
	const list = slots({ blocks: [block()] });
	assert.deepEqual(timesOn(list, "2030-01-07"), []);
	assert.ok(timesOn(list, "2030-01-08").includes("09:00"));
});

test("an hour range only removes slots that overlap it", () => {
	const list = slots({ blocks: [block({ allDay: false, startTime: "10:00", endTime: "11:00" })] });
	const day = timesOn(list, "2030-01-07");
	assert.equal(day[0], "09:00");
	assert.ok(!day.includes("09:15"));
	assert.ok(!day.includes("10:45"));
	assert.ok(day.includes("11:00"));
});

test("a multi-day block removes each date in the inclusive range", () => {
	const list = slots({ blocks: [block({ endDate: "2030-01-08" })] });
	assert.deepEqual(timesOn(list, "2030-01-07"), []);
	assert.deepEqual(timesOn(list, "2030-01-08"), []);
	assert.ok(timesOn(list, "2030-01-09").includes("09:00"));
});

test("a weekly block repeats only on its chosen weekdays, forever when the end date is empty", () => {
	const list = slots({ blocks: [block({ startDate: "2030-01-07", endDate: null, repeat: "weekly", weekdays: [5] })] });
	assert.deepEqual(timesOn(list, "2030-01-11"), []);
	assert.ok(timesOn(list, "2030-01-07").includes("09:00"));
	assert.ok(list.some((slot) => slot.localDate > "2030-01-14"));
});

test("blocks are read in their own time zone against an event in another zone", () => {
	const event = { timeZone: "Europe/Berlin", weekdays: [0, 1, 2, 3, 4, 5, 6] };
	const rules = { minNoticeMinutes: 0 };
	const unblocked = slots({ event, rules });
	assert.equal(timesOn(unblocked, "2030-01-07")[0], "09:00");
	// 03:00–04:00 in Bogota is 08:00–09:00 UTC, exactly Berlin's 09:00 slot in January.
	const list = slots({ event, rules, blocks: [block({ timeZone: "America/Bogota", allDay: false, startTime: "03:00", endTime: "04:00" })] });
	const day = timesOn(list, "2030-01-07");
	assert.ok(!day.includes("09:00"));
	assert.ok(!day.includes("09:45"));
	assert.equal(day[0], "10:00");
});

test("a date override replaces the weekly ranges and opens another weekday", () => {
	const overrides = [
		{ date: "2030-01-07", timeRanges: [{ startTime: "12:00", endTime: "13:00" }] },
		{ date: "2030-01-12", timeRanges: [{ startTime: "10:00", endTime: "11:00" }] },
	];
	const list = slots({ overrides });
	assert.deepEqual(timesOn(list, "2030-01-07"), ["12:00"]);
	assert.deepEqual(timesOn(list, "2030-01-12"), ["10:00"]);
});

test("an empty date override closes the date", () => {
	const list = slots({ overrides: [{ date: "2030-01-14", timeRanges: [] }] });
	assert.deepEqual(timesOn(list, "2030-01-14"), []);
});

test("explicit mode opens only the dates that have an override", () => {
	const list = slots({ rules: { availabilityMode: "explicit" }, overrides: [{ date: "2030-01-11", timeRanges: [{ startTime: "10:00", endTime: "11:00" }] }] });
	assert.deepEqual(timesOn(list, "2030-01-11"), ["10:00"]);
	assert.deepEqual(timesOn(list, "2030-01-07"), []);
});

test("buffers pad the existing calendar events", () => {
	const busy = [{ startsAt: new Date("2030-01-07T09:00:00Z"), endsAt: new Date("2030-01-07T10:00:00Z"), hostId: "host" }];
	const withoutBuffer = slots({ busy });
	assert.ok(timesOn(withoutBuffer, "2030-01-07").includes("10:00"));
	const withBuffer = slots({ busy, rules: { bufferBeforeMinutes: 30 } });
	const day = timesOn(withBuffer, "2030-01-07");
	assert.ok(!day.includes("10:00"));
	assert.equal(day[0], "10:30");
});

test("minimum notice moves the earliest bookable slot", () => {
	const list = slots({ rules: { minNoticeMinutes: 60 }, now: new Date("2030-01-07T08:30:00Z") });
	assert.equal(timesOn(list, "2030-01-07")[0], "09:30");
});

test("max days ahead limits the horizon", () => {
	const list = slots({ rules: { maxDaysAhead: 2 } });
	assert.deepEqual([...new Set(list.map((slot) => slot.localDate))], ["2030-01-07", "2030-01-08"]);
});

test("max per day counts this event's bookings for each host", () => {
	const busy = [{ startsAt: new Date("2030-01-07T08:00:00Z"), endsAt: new Date("2030-01-07T09:00:00Z"), hostId: "host", bookingEventId: "evt1" }];
	const list = slots({ busy, rules: { maxPerDay: 1 } });
	assert.deepEqual(timesOn(list, "2030-01-07"), []);
	assert.ok(timesOn(list, "2030-01-08").includes("09:00"));
});

test("per-weekday ranges replace the base hours only on their weekday", () => {
	const list = slots({ event: { weekdayRanges: { 1: [{ startTime: "12:00", endTime: "13:00" }] } } });
	assert.deepEqual(timesOn(list, "2030-01-07"), ["12:00"]);
	const tuesday = timesOn(list, "2030-01-08");
	assert.equal(tuesday[0], "09:00");
	assert.equal(tuesday.at(-1), "16:00");
});

test("an empty per-weekday range closes that weekday without touching the others", () => {
	const list = slots({ event: { weekdayRanges: { 1: [] } } });
	assert.deepEqual(timesOn(list, "2030-01-07"), []);
	assert.ok(timesOn(list, "2030-01-08").includes("09:00"));
});

test("the weekly schedule round-trips through its JSON column and legacy rows stay unchanged", () => {
	const base = [{ startTime: "09:00", endTime: "17:00" }];
	const legacy = JSON.stringify(base);
	assert.deepEqual(parseBookingWeeklyRanges(legacy), { timeRanges: base, weekdayRanges: {} });
	const perDay = { 1: [{ startTime: "12:00", endTime: "13:00" }] };
	assert.deepEqual(parseBookingWeeklyRanges(serializeBookingWeeklyRanges(base, perDay)), { timeRanges: base, weekdayRanges: perDay });
	assert.equal(serializeBookingWeeklyRanges(base, {}), legacy);
});

test("event input without per-weekday hours stays valid and bad per-day hours are rejected", () => {
	const body = { name: "Intro", hostIds: ["host"], durationMinutes: 30, weekdays: [1], timeRanges: [{ startTime: "09:00", endTime: "17:00" }], timeZone: "UTC", enabled: true };
	assert.ok(parseBookingEventInput(body));
	assert.deepEqual(parseBookingWeekdayRangesInput(undefined, 30), {});
	assert.equal(parseBookingWeekdayRangesInput({ 7: body.timeRanges }, 30), null);
	assert.equal(parseBookingWeekdayRangesInput({ 1: [{ startTime: "09:10", endTime: "10:00" }] }, 30), null);
	assert.deepEqual(parseBookingWeekdayRangesInput({ 1: [{ startTime: "12:00", endTime: "13:00" }] }, 30), { 1: [{ startTime: "12:00", endTime: "13:00" }] });
});

test("a monthly-nth block covers only the chosen occurrence of that weekday", () => {
	const monthly = block({ startDate: "2030-01-01", endDate: null, repeat: "monthly-nth", weekdays: [1], nth: 1 });
	const rules = { maxDaysAhead: 60 };
	const list = slots({ blocks: [monthly], rules });
	assert.deepEqual(timesOn(list, "2030-01-07"), []);
	assert.ok(timesOn(list, "2030-01-14").includes("09:00"));
	assert.deepEqual(timesOn(list, "2030-02-04"), []);
	assert.ok(timesOn(list, "2030-02-11").includes("09:00"));
});

test("nth -1 blocks the last weekday of the month", () => {
	const monthly = block({ startDate: "2030-01-01", endDate: null, repeat: "monthly-nth", weekdays: [1], nth: -1 });
	const rules = { maxDaysAhead: 60 };
	const list = slots({ blocks: [monthly], rules });
	assert.deepEqual(timesOn(list, "2030-01-28"), []);
	assert.ok(timesOn(list, "2030-01-21").includes("09:00"));
	assert.deepEqual(timesOn(list, "2030-02-25"), []);
});

test("monthly-nth block input is validated and stored inside the weekdays column", () => {
	const input = parseBookingBlockInput({ label: "Standup", timeZone: "UTC", startDate: "2030-01-01", endDate: null, allDay: true, repeat: "monthly-nth", weekdays: [1], nth: 2 });
	assert.deepEqual(input, { label: "Standup", timeZone: "UTC", startDate: "2030-01-01", endDate: null, allDay: true, startTime: null, endTime: null, repeat: "monthly-nth", weekdays: [1], nth: 2 });
	assert.deepEqual(parseBookingBlockWeekdays(serializeBookingBlockWeekdays(input.weekdays, input.nth)), { weekdays: [1], nth: 2 });
	assert.deepEqual(parseBookingBlockWeekdays("[1,2]"), { weekdays: [1, 2] });
	assert.equal(parseBookingBlockInput({ ...input, nth: 0 }), null);
	assert.equal(parseBookingBlockInput({ ...input, weekdays: [1, 2] }), null);
	assert.equal(parseBookingBlockInput({ ...input, repeat: "weekly" }).nth, undefined);
});

async function fixture(t, { blocked = false, busy = false } = {}) {
	const database = new SqliteDatabase(":memory:");
	t.after(() => database.db.close());
	await applyMigrations(database, join(root, "drizzle/migrations"));
	database.db.exec("INSERT INTO users (id, email, password_hash, name, created_at) VALUES ('host', 'host@example.com', 'hash', 'Host', 1)");
	if (blocked) database.db.prepare("INSERT INTO booking_blocks (id, user_id, label, time_zone, start_date, end_date, all_day, start_time, end_time, repeat, weekdays, created_at, updated_at) VALUES ('blk', 'host', '', 'UTC', '2030-01-07', NULL, 1, NULL, NULL, 'none', '[]', 1, 1)").run();
	if (busy) database.db.prepare("INSERT INTO calendar_events (id, user_id, title, starts_at, ends_at, response_status, created_at, updated_at) VALUES ('busy', 'host', 'Busy', ?, ?, NULL, 1, 1)").run(Date.parse("2030-01-07T10:00:00Z") / 1000, Date.parse("2030-01-07T11:00:00Z") / 1000);
	return { DB: database };
}

const START = "2030-01-07T10:00:00.000Z";
const END = "2030-01-07T11:00:00.000Z";

test("createBookedCalendarEvents refuses a slot that now falls inside a block", async (t) => {
	const env = await fixture(t, { blocked: true });
	assert.equal(await createBookedCalendarEvents(env, bookingEvent(), "Guest", "guest@example.net", START, END), false);
});

test("createBookedCalendarEvents refuses a double booking", async (t) => {
	const env = await fixture(t, { busy: true });
	assert.equal(await createBookedCalendarEvents(env, bookingEvent(), "Guest", "guest@example.net", START, END), false);
});

test("createBookedCalendarEvents still books a free slot", async (t) => {
	const env = await fixture(t);
	assert.equal(await createBookedCalendarEvents(env, bookingEvent(), "Guest", "guest@example.net", START, END), true);
});

test("a booked slot disappears from the available list", async (t) => {
	const env = await fixture(t);
	const tomorrow = new Date();
	tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
	tomorrow.setUTCHours(0, 0, 0, 0);
	const date = tomorrow.toISOString().slice(0, 10);
	const event = bookingEvent({ weekdays: [0, 1, 2, 3, 4, 5, 6] });
	const startsAt = `${date}T10:00:00.000Z`;
	const endsAt = `${date}T11:00:00.000Z`;
	const before = await availableBookingSlots(env, event);
	assert.ok(before.some((slot) => slot.startsAt === startsAt));
	assert.equal(await createBookedCalendarEvents(env, event, "Guest", "guest@example.net", startsAt, endsAt), true);
	const after = await availableBookingSlots(env, event);
	assert.ok(!after.some((slot) => slot.startsAt === startsAt));
});
