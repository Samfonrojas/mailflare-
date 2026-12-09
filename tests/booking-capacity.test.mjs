import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import test, { after } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const directory = mkdtempSync(join(root, "node_modules", "mailflare-booking-capacity-"));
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
		sourcefile: "booking-capacity-entry.ts",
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
const START_SECONDS = Date.parse(START) / 1000;
const NOW = new Date("2030-01-01T00:00:00.000Z");
const RULES = { bufferBeforeMinutes: 0, bufferAfterMinutes: 0, minNoticeMinutes: 0, maxDaysAhead: 365, maxPerDay: null, availabilityMode: "weekly" };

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
		weekdays: [2],
		startTime: "10:00",
		endTime: "11:00",
		timeRanges: [{ startTime: "10:00", endTime: "11:00" }],
		timeZone: "UTC",
		enabled: true,
		...overrides,
	};
}

async function fixture(t, capacity) {
	const database = new SqliteDatabase(":memory:");
	t.after(() => database.db.close());
	await applyMigrations(database, join(root, "drizzle/migrations"));
	database.db.exec("INSERT INTO users (id, email, password_hash, name, created_at) VALUES ('host', 'host@example.com', 'hash', 'Host', 1)");
	database.db
		.prepare(
			"INSERT INTO booking_events (id, user_id, name, slug, host_ids, duration_minutes, start_time, end_time, time_ranges, weekdays, time_zone, capacity, created_at, updated_at) VALUES ('evt1', 'host', 'Intro', 'intro', ?, ?, '10:00', '11:00', ?, '[2]', 'UTC', ?, 1, 1)",
		)
		.run(JSON.stringify(["host"]), 60, JSON.stringify([{ startTime: "10:00", endTime: "11:00" }]), capacity);
	return { DB: database };
}

test("the default capacity of one accepts a single booking per slot", async (t) => {
	const env = await fixture(t, 1);
	const event = bookingEvent({ capacity: 1 });
	assert.equal(await createBookedCalendarEvents(env, event, "Guest", "guest@example.net", START, END), true);
	assert.equal(await createBookedCalendarEvents(env, event, "Guest 2", "guest2@example.net", START, END), false);
});

test("capacity three accepts three bookings at one slot and rejects the fourth", async (t) => {
	const env = await fixture(t, 3);
	const event = bookingEvent({ capacity: 3 });
	for (let index = 1; index <= 3; index++) {
		assert.equal(await createBookedCalendarEvents(env, event, `Guest ${index}`, `guest${index}@example.net`, START, END), true, String(index));
	}
	assert.equal(await createBookedCalendarEvents(env, event, "Guest 4", "guest4@example.net", START, END), false);
	const rows = env.DB.db.prepare("SELECT id FROM booking_reservations WHERE starts_at = ?").all(START_SECONDS);
	assert.equal(rows.length, 3);
});

test("computeBookingSlots reports and removes a slot by its remaining seats", () => {
	const event = bookingEvent({ capacity: 3 });
	const free = computeBookingSlots({ event, rules: RULES, now: NOW });
	const freeSlot = free.find((slot) => slot.startsAt === START);
	assert.equal(freeSlot.remaining, 3);
	assert.equal(freeSlot.capacity, 3);

	const oneReserved = computeBookingSlots({ event, rules: RULES, reserved: new Map([[START, 1]]), now: NOW });
	assert.equal(oneReserved.find((slot) => slot.startsAt === START).remaining, 2);

	const full = computeBookingSlots({ event, rules: RULES, reserved: new Map([[START, 3]]), now: NOW });
	assert.equal(full.find((slot) => slot.startsAt === START), undefined);
});
