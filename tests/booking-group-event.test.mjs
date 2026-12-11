import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import test, { after } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const directory = mkdtempSync(join(root, "node_modules", "mailflare-booking-group-"));
after(() => rmSync(directory, { recursive: true, force: true }));
await build({
	stdin: {
		contents: `
			export { SqliteDatabase } from "./server/runtime/sqlite-database.ts";
			export { applyMigrations } from "./server/runtime/migrate.ts";
			export { createBookedCalendarEvents } from "./src/lib/booking/create.ts";
			export { computeBookingSlots } from "./src/lib/booking/slots.ts";
		`,
		resolveDir: root,
		sourcefile: "booking-group-event-entry.ts",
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
const { SqliteDatabase, applyMigrations, createBookedCalendarEvents, computeBookingSlots } = await import(pathToFileURL(join(directory, "entry.mjs")).href);

const START = "2030-01-08T10:00:00.000Z";
const END = "2030-01-08T11:00:00.000Z";
const START2 = "2030-01-08T11:00:00.000Z";
const END2 = "2030-01-08T12:00:00.000Z";
const NOW = new Date("2030-01-01T00:00:00.000Z");
const RULES = { bufferBeforeMinutes: 0, bufferAfterMinutes: 0, minNoticeMinutes: 0, maxDaysAhead: 365, maxPerDay: null, capacityPerSlot: 3, availabilityMode: "weekly" };

function bookingEvent(hostIds, overrides = {}) {
	return {
		id: "evt1",
		userId: hostIds[0],
		hostIds,
		name: "Intro",
		slug: "intro",
		description: "",
		color: "#2563eb",
		durationMinutes: 60,
		location: "",
		weekdays: [2],
		startTime: "10:00",
		endTime: "12:00",
		timeRanges: [{ startTime: "10:00", endTime: "12:00" }],
		timeZone: "UTC",
		enabled: true,
		...overrides,
	};
}

// Schema stays at 0110: capacity is booking_event_rules.capacity_per_slot, there is no reservations table.
async function fixture(t, { capacity, hosts = ["host"] }) {
	const database = new SqliteDatabase(":memory:");
	t.after(() => database.db.close());
	await applyMigrations(database, join(root, "drizzle/migrations"));
	for (const host of hosts) database.db.prepare("INSERT INTO users (id, email, password_hash, name, created_at) VALUES (?, ?, 'hash', ?, 1)").run(host, `${host}@example.com`, host);
	database.db
		.prepare(
			"INSERT INTO booking_events (id, user_id, name, slug, host_ids, duration_minutes, start_time, end_time, time_ranges, weekdays, time_zone, created_at, updated_at) VALUES ('evt1', ?, 'Intro', 'intro', ?, 60, '10:00', '12:00', ?, '[2]', 'UTC', 1, 1)",
		)
		.run(hosts[0], JSON.stringify(hosts), JSON.stringify([{ startTime: "10:00", endTime: "12:00" }]));
	database.db.prepare("INSERT INTO booking_event_rules (event_id, capacity_per_slot, updated_at) VALUES ('evt1', ?, 1)").run(capacity);
	return { DB: database };
}

function eventRows(database) {
	return database.db.prepare("SELECT id, user_id, title, starts_at, attendees FROM calendar_events ORDER BY user_id, starts_at").all();
}

function seatCount(database) {
	return Math.max(0, ...eventRows(database).map((row) => JSON.parse(row.attendees ?? "[]").length));
}

test("three guests share one calendar event for a single host", async (t) => {
	const env = await fixture(t, { capacity: 3 });
	const event = bookingEvent(["host"]);
	for (let index = 1; index <= 3; index++) {
		assert.equal(await createBookedCalendarEvents(env, event, `Guest ${index}`, `guest${index}@example.net`, START, END), true, String(index));
	}
	const rows = eventRows(env.DB);
	assert.equal(rows.length, 1);
	assert.match(rows[0].title, /^Intro con Guest 1$/);
	const stored = env.DB.db.prepare("SELECT description, invite_message_id FROM calendar_events").get();
	assert.match(stored.description, /^Reservado por Guest 1 \(guest1@example\.net\)/);
	assert.doesNotMatch(stored.description, /mailflare-booking:/);
	assert.equal(stored.invite_message_id, "mailflare-booking:evt1");
	assert.deepEqual(JSON.parse(rows[0].attendees), ["guest1@example.net", "guest2@example.net", "guest3@example.net"]);
	assert.equal(seatCount(env.DB), 3);

	assert.equal(await createBookedCalendarEvents(env, event, "Guest 4", "guest4@example.net", START, END), false);
	assert.equal(eventRows(env.DB).length, 1);
	assert.equal(seatCount(env.DB), 3);
});

test("two hosts keep one shared event each with the same attendees", async (t) => {
	const env = await fixture(t, { capacity: 3, hosts: ["host", "host2"] });
	const event = bookingEvent(["host", "host2"]);
	for (let index = 1; index <= 3; index++) {
		assert.equal(await createBookedCalendarEvents(env, event, `Guest ${index}`, `guest${index}@example.net`, START, END), true, String(index));
	}
	const rows = eventRows(env.DB);
	assert.equal(rows.length, 2);
	assert.deepEqual(rows.map((row) => row.user_id), ["host", "host2"]);
	for (const row of rows) assert.deepEqual(JSON.parse(row.attendees), ["guest1@example.net", "guest2@example.net", "guest3@example.net"]);
	assert.equal(seatCount(env.DB), 3);
});

test("a personal event added later blocks further guests on the shared event", async (t) => {
	const env = await fixture(t, { capacity: 3 });
	const event = bookingEvent(["host"]);
	assert.equal(await createBookedCalendarEvents(env, event, "Guest 1", "guest1@example.net", START, END), true);
	env.DB.db
		.prepare("INSERT INTO calendar_events (id, user_id, title, starts_at, ends_at, created_at, updated_at) VALUES ('personal', 'host', 'Busy', ?, ?, 1, 1)")
		.run(Date.parse(START) / 1000, Date.parse(END) / 1000);
	assert.equal(await createBookedCalendarEvents(env, event, "Guest 2", "guest2@example.net", START, END), false);
	const rows = env.DB.db.prepare("SELECT id, attendees FROM calendar_events ORDER BY id").all();
	assert.equal(rows.length, 2);
	assert.deepEqual(JSON.parse(rows.find((row) => row.id === "personal").attendees ?? "[]"), []);
	assert.equal(seatCount(env.DB), 1);
});

test("a different slot gets its own event", async (t) => {
	const env = await fixture(t, { capacity: 3 });
	const event = bookingEvent(["host"]);
	assert.equal(await createBookedCalendarEvents(env, event, "Guest 1", "guest1@example.net", START, END), true);
	assert.equal(await createBookedCalendarEvents(env, event, "Guest 2", "guest2@example.net", START2, END2), true);
	const rows = eventRows(env.DB);
	assert.equal(rows.length, 2);
	assert.deepEqual(rows.map((row) => JSON.parse(row.attendees)), [["guest1@example.net"], ["guest2@example.net"]]);
});

test("a shared event does not block its slot and still counts everyone", () => {
	const event = bookingEvent(["host"]);
	const shared = { startsAt: new Date(START), endsAt: new Date(END), hostId: "host", bookingEventId: "evt1", attendeeCount: 1 };
	const atStart = (list) => list.find((slot) => slot.startsAt === START);
	assert.equal(atStart(computeBookingSlots({ event, rules: RULES, now: NOW })).remaining, 3);
	assert.equal(atStart(computeBookingSlots({ event, rules: RULES, busy: [shared], now: NOW })).remaining, 2);
	assert.equal(atStart(computeBookingSlots({ event, rules: RULES, busy: [{ ...shared, attendeeCount: 2 }], now: NOW })).remaining, 1);
	assert.equal(atStart(computeBookingSlots({ event, rules: RULES, busy: [{ ...shared, attendeeCount: 3 }], now: NOW })), undefined);

	assert.ok(atStart(computeBookingSlots({ event, rules: RULES, busy: [shared], now: NOW })));
	assert.equal(computeBookingSlots({ event, rules: { ...RULES, maxPerDay: 2 }, busy: [{ ...shared, attendeeCount: 2 }], now: NOW }).find((slot) => slot.startsAt === START), undefined);
});
