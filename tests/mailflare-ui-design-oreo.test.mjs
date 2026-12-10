import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path) => readFileSync(join(root, path), "utf8");

const languageHosts = [
	"src/app/page.tsx",
	"src/components/auth/auth-shell.tsx",
	"src/components/settings/account-settings.tsx",
	"src/app/book/[userId]/page.tsx",
	"src/app/book/[userId]/[eventId]/page.tsx",
];

test("ninguna pantalla renderiza ni importa el selector de idioma", () => {
	for (const file of languageHosts) {
		const source = read(file);
		assert.ok(!source.includes("LanguageSelector"), `${file} todavía referencia el selector`);
		assert.ok(!source.includes("mailflare-locale"), `${file} todavía usa la cookie de idioma`);
	}
});

test("el editor de reservas no repite el diálogo ni la fila de acciones", () => {
	const lines = read("src/app/(calendar)/booking/booking-editor.tsx").split("\n");
	for (let index = 1; index < lines.length; index += 1) {
		const current = lines[index].trim();
		if (current.length < 50) continue;
		assert.notEqual(current, lines[index - 1].trim(), `línea duplicada ${index + 1}`);
	}
});

test("los minutos de booking son 0,5,10,...,60", () => {
	const source = read("src/lib/booking/minutes.ts");
	assert.match(source, /BOOKING_MINUTE_OPTIONS = Array\.from\(\{ length: 13 \}, \(_, index\) => index \* 5\)/);
	assert.match(source, /BOOKING_DURATION_OPTIONS = BOOKING_MINUTE_OPTIONS\.filter\(\(minutes\) => minutes > 0\)/);
	const expected = Array.from({ length: 13 }, (_, index) => index * 5);
	assert.deepEqual(expected, [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60]);
});

test("los selects de booking vienen del sistema de diseño", () => {
	for (const file of [
		"src/app/(calendar)/booking/booking-editor.tsx",
		"src/app/(calendar)/booking/booking-rules-sections.tsx",
		"src/app/(calendar)/booking/unavailable-times.tsx",
		"src/app/book/[userId]/[eventId]/page.tsx",
	]) {
		const source = read(file);
		assert.ok(!source.includes('from "@/components/ui/select"'), `${file} importa el select heredado`);
		assert.ok(source.includes("Select"), `${file} no usa Select`);
	}
	const repeat = read("src/app/(calendar)/calendar/page.tsx");
	assert.ok(!repeat.includes("valuePrefix={" ), "la etiqueta de Repetir sigue pegada al selector");
});

test("los valores visibles de booking siguen en español", () => {
	const es = JSON.parse(read("public/locales/es.json"));
	assert.equal(es["booking.editor.differentHours"], "Horarios distintos por día");
	assert.equal(es["public.slotUnavailable"], "Ese horario ya no está disponible.");
	assert.equal(es["settings.account.generalDescription"], "Zona horaria de tu cuenta.");
	const page = read("src/app/book/[userId]/[eventId]/page.tsx");
	assert.ok(page.includes('t("public.slotUnavailable")'));
	assert.ok(!page.includes("That time is no longer available."));
	const apiAuth = read("src/lib/calendar/api-auth.ts");
	assert.ok(!apiAuth.includes('"Unauthorized"'));
	assert.ok(!apiAuth.includes('"Permission denied"'));
	assert.ok(read("src/lib/booking/confirmation-utils.ts").includes('|| "invitado"'));
});

test("la antelación mínima por defecto es cero y la capacidad sigue en uno", () => {
	const slots = read("src/lib/booking/slots.ts");
	assert.match(slots, /minNoticeMinutes: 0,/);
	assert.match(slots, /boundedInteger\(value\?\.minNoticeMinutes, 0, 0, 10080\)/);
	assert.match(slots, /capacityPerSlot: 1,/);
	assert.match(read("src/lib/booking/rules-utils.ts"), /integerIn\(input\.minNoticeMinutes, 0, 10080, 0\)/);
});
