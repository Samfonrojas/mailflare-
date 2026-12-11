import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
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
			export { computeBookingSlots, bookingSlotAllowed } from "./src/lib/booking/slots.ts";
			export { normalizeBookingRules } from "./src/lib/booking/slots.ts";
			export { parseBookingRulesInput } from "./src/lib/booking/rules-utils.ts";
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
const { SqliteDatabase, applyMigrations, createBookedCalendarEvents, computeBookingSlots, bookingSlotAllowed, normalizeBookingRules, parseBookingRulesInput } = await import(pathToFileURL(join(directory, "entry.mjs")).href);

const NOW = new Date("2030-01-07T00:00:00.000Z");
const START = "2030-01-07T14:00:00.000Z";
const END = "2030-01-07T15:00:00.000Z";
const MARKER = "mailflare-booking:evt1";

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

function bookedInterval(eventId = "evt1") {
	return { startsAt: new Date(START), endsAt: new Date(END), hostId: "host", bookingEventId: eventId };
}

function hasSlot(list) {
	return list.some((slot) => slot.startsAt === START);
}

test("capacityPerSlot defaults to one and is validated from event input", () => {
	assert.equal(normalizeBookingRules({}).capacityPerSlot, 1);
	assert.equal(normalizeBookingRules({ capacityPerSlot: 5 }).capacityPerSlot, 5);
	assert.equal(normalizeBookingRules({ capacityPerSlot: 0 }).capacityPerSlot, 1);
	assert.equal(parseBookingRulesInput({ capacityPerSlot: 5 }).capacityPerSlot, 5);
	assert.equal(parseBookingRulesInput({ capacityPerSlot: 0 }), null);
	assert.equal(parseBookingRulesInput({ capacityPerSlot: 101 }), null);
});

test("a slot with one booking stays offered when capacity is two", () => {
	const list = computeBookingSlots({ event: bookingEvent(), rules: { capacityPerSlot: 2, minNoticeMinutes: 0 }, busy: [bookedInterval()], now: NOW });
	assert.ok(hasSlot(list));
	assert.ok(bookingSlotAllowed({ event: bookingEvent(), rules: { capacityPerSlot: 2, minNoticeMinutes: 0 }, busy: [bookedInterval()], startsAt: new Date(START), endsAt: new Date(END), now: NOW }));
});

test("a full slot is no longer offered or accepted", () => {
	const rule = { capacityPerSlot: 2, minNoticeMinutes: 0 };
	const busy = [bookedInterval(), { ...bookedInterval(), hostId: "host2" }, { ...bookedInterval(), hostId: "host" }, { ...bookedInterval(), hostId: "host2" }];
	const event = bookingEvent({ hostIds: ["host", "host2"] });
	assert.equal(hasSlot(computeBookingSlots({ event, rules: rule, busy, now: NOW })), false);
	assert.equal(bookingSlotAllowed({ event, rules: rule, busy, startsAt: new Date(START), endsAt: new Date(END), now: NOW }), false);
});

test("a normal busy event still blocks a slot with free capacity", () => {
	const rule = { capacityPerSlot: 5, minNoticeMinutes: 0 };
	const busy = [{ startsAt: new Date(START), endsAt: new Date(END), hostId: "host", bookingEventId: null }];
	assert.equal(hasSlot(computeBookingSlots({ event: bookingEvent(), rules: rule, busy, now: NOW })), false);
	assert.equal(bookingSlotAllowed({ event: bookingEvent(), rules: rule, busy, startsAt: new Date(START), endsAt: new Date(END), now: NOW }), false);
});

async function fixture(t, capacity) {
	const database = new SqliteDatabase(":memory:");
	t.after(() => database.db.close());
	await applyMigrations(database, join(root, "drizzle/migrations"));
	database.db.exec("INSERT INTO users (id, email, password_hash, name, created_at) VALUES ('host', 'host@example.com', 'hash', 'Host', 1)");
	database.db.prepare("INSERT INTO booking_events (id, user_id, name, duration_minutes, created_at, updated_at) VALUES ('evt1', 'host', 'Intro', 60, 1, 1)").run();
	database.db.prepare("INSERT INTO booking_event_rules (event_id, capacity_per_slot, updated_at) VALUES ('evt1', ?, 1)").run(capacity);
	return { env: { DB: database }, db: database.db };
}

function insertCalendarEvent(db, { id, title, description, startsAt = START, endsAt = END }) {
	db.prepare("INSERT INTO calendar_events (id, user_id, title, description, starts_at, ends_at, created_at, updated_at) VALUES (?, 'host', ?, ?, ?, ?, 1, 1)")
		.run(id, title, description, Date.parse(startsAt) / 1000, Date.parse(endsAt) / 1000);
}

function insertBooking(db, index) {
	insertCalendarEvent(db, { id: `booking-${index}`, title: `Intro with Guest ${index}`, description: `Booked by Guest ${index} (guest@example.net)\n\n${MARKER}` });
}

/** Fila nueva: el vínculo vive en invite_message_id y la descripción es solo texto visible en español. */
function insertInternalBooking(db, index) {
	db.prepare("INSERT INTO calendar_events (id, user_id, title, description, invite_message_id, attendees, starts_at, ends_at, created_at, updated_at) VALUES (?, 'host', ?, ?, ?, ?, ?, ?, 1, 1)")
		.run(`internal-${index}`, `Intro con Guest ${index}`, `Reservado por Guest ${index} (guest@example.net)`, MARKER, JSON.stringify([`guest${index}@example.net`]), Date.parse(START) / 1000, Date.parse(END) / 1000);
}

test("the insert shares one event across five bookings for a slot and rejects the sixth", async (t) => {
	const { env, db } = await fixture(t, 5);
	const event = bookingEvent();
	for (let index = 0; index < 5; index++) {
		assert.equal(await createBookedCalendarEvents(env, event, `Guest ${index}`, `guest${index}@example.net`, START, END), true, `booking ${index + 1}`);
	}
	assert.equal(db.prepare("SELECT count(*) AS n FROM calendar_events").get().n, 1);
	assert.deepEqual(JSON.parse(db.prepare("SELECT attendees FROM calendar_events").get().attendees), ["guest0@example.net", "guest1@example.net", "guest2@example.net", "guest3@example.net", "guest4@example.net"]);
	assert.equal(await createBookedCalendarEvents(env, event, "Guest 6", "guest6@example.net", START, END), false);
	assert.equal(db.prepare("SELECT count(*) AS n FROM calendar_events").get().n, 1);
});

test("the insert keeps refusing a normal busy event when capacity is free", async (t) => {
	const { env, db } = await fixture(t, 5);
	insertCalendarEvent(db, { id: "busy", title: "Busy", description: "" });
	assert.equal(await createBookedCalendarEvents(env, bookingEvent(), "Guest", "guest@example.net", START, END), false);
});

test("the insert keeps refusing a booking made through another event", async (t) => {
	const { env, db } = await fixture(t, 5);
	insertCalendarEvent(db, { id: "other", title: "Other with Guest", description: `Booked by Guest (guest@example.net)\n\nmailflare-booking:other` });
	assert.equal(await createBookedCalendarEvents(env, bookingEvent(), "Guest", "guest@example.net", START, END), false);
});

test("a slot filled by earlier bookings is rejected even when the page was stale", async (t) => {
	const { env, db } = await fixture(t, 2);
	insertBooking(db, 1);
	insertBooking(db, 2);
	assert.equal(await createBookedCalendarEvents(env, bookingEvent(), "Guest 3", "guest3@example.net", START, END), false);
});

test("el vínculo interno comparte el evento y descuenta el cupo sin marcador en la descripción", async (t) => {
	const { env, db } = await fixture(t, 2);
	insertInternalBooking(db, 1);
	assert.equal(await createBookedCalendarEvents(env, bookingEvent(), "Guest 2", "guest2@example.net", START, END), true);
	const rows = db.prepare("SELECT id, attendees, description, invite_message_id FROM calendar_events").all();
	assert.equal(rows.length, 1);
	assert.deepEqual(JSON.parse(rows[0].attendees), ["guest1@example.net", "guest2@example.net"]);
	assert.equal(rows[0].invite_message_id, MARKER);
	assert.doesNotMatch(rows[0].description, /mailflare-booking:/);
	assert.equal(await createBookedCalendarEvents(env, bookingEvent(), "Guest 3", "guest3@example.net", START, END), false);
});

test("every locale translates the slot-unavailable and capacity labels", () => {
	const localesDir = join(root, "public", "locales");
	const files = ["en.json", ...readdirSync(localesDir).filter((file) => file.endsWith(".json"))];
	const en = JSON.parse(readFileSync(join(root, "src", "lib", "i18n", "en.json"), "utf8"));
	assert.ok(en["public.slotUnavailable"], "English slot-unavailable key");
	assert.ok(en["booking.editor.capacityPerSlot"], "English capacity label");
	for (const file of files) {
		const path = file === "en.json" ? join(root, "src", "lib", "i18n", "en.json") : join(localesDir, file);
		const messages = JSON.parse(readFileSync(path, "utf8"));
		assert.ok(typeof messages["public.slotUnavailable"] === "string" && messages["public.slotUnavailable"].length > 0, `${file} slot-unavailable`);
		assert.ok(typeof messages["booking.editor.capacityPerSlot"] === "string" && messages["booking.editor.capacityPerSlot"].length > 0, `${file} capacity label`);
	}
	const es = JSON.parse(readFileSync(join(localesDir, "es.json"), "utf8"));
	assert.equal(es["public.slotUnavailable"], "Ese horario ya no está disponible.");
	assert.equal(es["public.slotsLeft.one"], "Queda {count} cupo");
	assert.equal(es["public.slotsLeft.other"], "Quedan {count} cupos");
	assert.equal(es["public.notesLabel"], "Notas (opcional)");
	assert.ok(es["public.notesPlaceholder"]);
	assert.equal(en["public.slotsLeft.one"], "{count} seat left");
	assert.equal(en["public.notesLabel"], "Notes (optional)");
	const page = readFileSync(join(root, "src", "app", "book", "[userId]", "[eventId]", "page.tsx"), "utf8");
	assert.ok(page.includes('t("public.slotUnavailable")'), "booking page translates the API error");
	assert.ok(page.includes('t("public.notesLabel")'), "booking page uses the short notes label");
	assert.ok(!page.includes("booking-time-zone"), "booking page has no time zone dropdown");
	assert.ok(page.includes('PUBLIC_BOOKING_TIME_ZONE'), "booking page fixes America/Bogota");
	const route = readFileSync(join(root, "src", "app", "api", "public", "booking", "[eventId]", "route.ts"), "utf8");
	assert.ok(route.includes("Ese horario ya no está disponible."), "API answers in Spanish");
	assert.ok(!route.includes("That time is no longer available."), "API no longer answers in English");
});

test("capacity_per_slot exists in all three dialect migrations", () => {
	for (const dir of ["migrations", "migrations-pg", "migrations-mysql"]) {
		const files = readdirSync(join(root, "drizzle", dir)).filter((file) => file.endsWith(".sql"));
		assert.ok(files.some((file) => readFileSync(join(root, "drizzle", dir, file), "utf8").includes("capacity_per_slot")), `${dir} capacity column`);
	}
});
