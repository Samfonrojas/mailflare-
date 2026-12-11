import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import test, { after } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const directory = mkdtempSync(join(root, "node_modules", "mailflare-booking-create-"));
after(() => rmSync(directory, { recursive: true, force: true }));
await build({
	stdin: {
		contents: `
			export { SqliteDatabase } from "./server/runtime/sqlite-database.ts";
			export { applyMigrations } from "./server/runtime/migrate.ts";
			export { createBookedCalendarEvents } from "./src/lib/booking/create.ts";
		`,
		resolveDir: root,
		sourcefile: "booking-create-entry.ts",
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
const { SqliteDatabase, applyMigrations, createBookedCalendarEvents } = await import(pathToFileURL(join(directory, "entry.mjs")).href);

const START = "2030-01-07T10:00:00.000Z";
const END = "2030-01-07T11:00:00.000Z";
const bookingEvent = { hostIds: ["host"], name: "Intro", location: "", color: "#2563eb", timeZone: "UTC" };

async function fixture(t, responseStatus) {
	const database = new SqliteDatabase(":memory:");
	t.after(() => database.db.close());
	await applyMigrations(database, join(root, "drizzle/migrations"));
	database.db.exec("INSERT INTO users (id, email, password_hash, name, created_at) VALUES ('host', 'host@example.com', 'hash', 'Host', 1)");
	database.db
		.prepare("INSERT INTO calendar_events (id, user_id, title, starts_at, ends_at, response_status, created_at, updated_at) VALUES ('busy', 'host', 'Busy', ?, ?, ?, 1, 1)")
		.run(Date.parse(START) / 1000, Date.parse(END) / 1000, responseStatus);
	return { DB: database };
}

test("an unanswered invitation does not block a booking, matching the slot list", async (t) => {
	const env = await fixture(t, "needs-action");
	assert.equal(await createBookedCalendarEvents(env, bookingEvent, "Guest", "guest@example.net", START, END), true);
});

test("an accepted or own event still blocks the slot", async (t) => {
	for (const status of [null, "accepted"]) {
		const env = await fixture(t, status);
		assert.equal(await createBookedCalendarEvents(env, bookingEvent, "Guest", "guest@example.net", START, END), false, String(status));
	}
});

test("an existing marked event receives the new attendee instead of a second row", async (t) => {
	const database = new SqliteDatabase(":memory:");
	t.after(() => database.db.close());
	await applyMigrations(database, join(root, "drizzle/migrations"));
	database.db.exec("INSERT INTO users (id, email, password_hash, name, created_at) VALUES ('host', 'host@example.com', 'hash', 'Host', 1)");
	database.db.prepare("INSERT INTO booking_events (id, user_id, name, duration_minutes, created_at, updated_at) VALUES ('evt1', 'host', 'Intro', 60, 1, 1)").run();
	database.db.prepare("INSERT INTO booking_event_rules (event_id, capacity_per_slot, updated_at) VALUES ('evt1', 2, 1)").run();
	database.db
		.prepare("INSERT INTO calendar_events (id, user_id, title, description, attendees, starts_at, ends_at, created_at, updated_at) VALUES ('shared', 'host', 'Intro with First', ?, ?, ?, ?, 1, 1)")
		.run(`Booked by First (first@example.net)\n\nmailflare-booking:evt1`, JSON.stringify(["first@example.net"]), Date.parse(START) / 1000, Date.parse(END) / 1000);
	const event = { ...bookingEvent, id: "evt1" };
	assert.equal(await createBookedCalendarEvents({ DB: database }, event, "Guest", "guest@example.net", START, END), true);
	const rows = database.db.prepare("SELECT attendees, description, invite_message_id FROM calendar_events WHERE user_id = 'host'").all();
	assert.equal(rows.length, 1);
	assert.deepEqual(JSON.parse(rows[0].attendees), ["first@example.net", "guest@example.net"]);
	assert.match(rows[0].description, /mailflare-booking:evt1/);
	assert.match(rows[0].description, /También reservado por Guest \(guest@example\.net\)/);
	assert.equal(rows[0].invite_message_id, "mailflare-booking:evt1");
});

test("nuevas reservas: título y descripción en español sin marcador visible", async (t) => {
	const database = new SqliteDatabase(":memory:");
	t.after(() => database.db.close());
	await applyMigrations(database, join(root, "drizzle/migrations"));
	database.db.exec("INSERT INTO users (id, email, password_hash, name, created_at) VALUES ('host', 'host@example.com', 'hash', 'Host', 1)");
	database.db.prepare("INSERT INTO booking_events (id, user_id, name, duration_minutes, created_at, updated_at) VALUES ('evt1', 'host', 'Intro', 60, 1, 1)").run();
	database.db.prepare("INSERT INTO booking_event_rules (event_id, capacity_per_slot, updated_at) VALUES ('evt1', 1, 1)").run();
	const event = { ...bookingEvent, id: "evt1" };
	assert.equal(await createBookedCalendarEvents({ DB: database }, event, "Ana", "ana@example.net", START, END, "Sin cafeína"), true);
	const row = database.db.prepare("SELECT title, description, invite_message_id FROM calendar_events WHERE user_id = 'host'").get();
	assert.equal(row.title, "Intro con Ana");
	assert.equal(row.description, "Reservado por Ana (ana@example.net)\n\nSin cafeína");
	assert.doesNotMatch(row.description, /mailflare-booking:|with |Booked by|Also booked by/);
	assert.equal(row.invite_message_id, "mailflare-booking:evt1");
});
