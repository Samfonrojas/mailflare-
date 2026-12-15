/**
 * Spanish text for the downloaded app-booking plugin. The plugin lives in gitignored
 * `packages/` and fetch-plugins.mjs restores upstream source on a fresh checkout, so this
 * runs in db:bundle right after the fetch. It changes user-visible text only: every rule is
 * a whole source line with identical conditions, HTTP codes, keys, placeholders and email
 * structure. Idempotent; throws if upstream drifts and neither line is found.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const plugin = process.env.MAILFLARE_BOOKING_PLUGIN_DIR || join(root, "packages", "plugin-app-booking");

const rules = [
  { file: "src/routes/public/booking/route.ts", from: "\tif (!username && !userId) return NextResponse.json({ error: \"Missing booking page\" }, { status: 400 });", to: "\tif (!username && !userId) return NextResponse.json({ error: \"Falta la página de reservas\" }, { status: 400 });" },
  { file: "src/routes/public/booking/route.ts", from: "\tif (!user) return NextResponse.json({ error: \"Booking page not found\" }, { status: 404 });", to: "\tif (!user) return NextResponse.json({ error: \"No se encontró la página de reservas\" }, { status: 404 });" },
  { file: "src/routes/public/booking/[eventId]/route.ts", from: "\tif (!found) return NextResponse.json({ error: \"Booking event not found\" }, { status: 404 });", to: "\tif (!found) return NextResponse.json({ error: \"No se encontró el evento de reservas\" }, { status: 404 });" },
  { file: "src/routes/public/booking/[eventId]/route.ts", from: "\tif (!(await allowBookingAttempt(getEnv(), request))) return NextResponse.json({ error: \"Too many booking attempts. Try again in a minute.\" }, { status: 429 });", to: "\tif (!(await allowBookingAttempt(getEnv(), request))) return NextResponse.json({ error: \"Demasiados intentos de reserva. Inténtalo de nuevo en un minuto.\" }, { status: 429 });" },
  { file: "src/routes/public/booking/[eventId]/route.ts", from: "\tif (!name || name.length > 120 || !/^\\S+@\\S+\\.\\S+$/.test(email) || email.length > 254 || typeof body?.startsAt !== \"string\") return NextResponse.json({ error: \"Enter your name, email, and a time.\" }, { status: 400 });", to: "\tif (!name || name.length > 120 || !/^\\S+@\\S+\\.\\S+$/.test(email) || email.length > 254 || typeof body?.startsAt !== \"string\") return NextResponse.json({ error: \"Introduce tu nombre, correo y un horario.\" }, { status: 400 });" },
  { file: "src/routes/public/booking/[eventId]/route.ts", from: "\tif (!guestEmails || notes.length > 2000 || (body?.notes !== undefined && typeof body.notes !== \"string\")) return NextResponse.json({ error: \"Check the guest emails and meeting notes.\" }, { status: 400 });", to: "\tif (!guestEmails || notes.length > 2000 || (body?.notes !== undefined && typeof body.notes !== \"string\")) return NextResponse.json({ error: \"Revisa los correos de los invitados y las notas de la reunión.\" }, { status: 400 });" },
  { file: "src/routes/public/booking/[eventId]/route.ts", from: "\tif (!slot) return NextResponse.json({ error: \"That time is no longer available.\" }, { status: 409 });", to: "\tif (!slot) return NextResponse.json({ error: \"Ese horario ya no está disponible.\" }, { status: 409 });" },
  { file: "src/routes/public/booking/[eventId]/route.ts", from: "\tif (!calendar && !ownList) return NextResponse.json({ error: \"Booking is not available right now.\" }, { status: 503 });", to: "\tif (!calendar && !ownList) return NextResponse.json({ error: \"Las reservas no están disponibles en este momento.\" }, { status: 503 });" },
  { file: "src/routes/public/booking/[eventId]/route.ts", from: "\t\tif (!groupId) return NextResponse.json({ error: \"That time is no longer available.\" }, { status: 409 });", to: "\t\tif (!groupId) return NextResponse.json({ error: \"Ese horario ya no está disponible.\" }, { status: 409 });" },
  { file: "src/routes/public/booking/[eventId]/route.ts", from: "\t\t\treturn NextResponse.json({ error: \"That time is no longer available.\" }, { status: 409 });", to: "\t\t\treturn NextResponse.json({ error: \"Ese horario ya no está disponible.\" }, { status: 409 });" },
  { file: "src/routes/booking/route.ts", from: "\tif (!user) return NextResponse.json({ error: \"Unauthorized\" }, { status: 401 });", to: "\tif (!user) return NextResponse.json({ error: \"No autorizado\" }, { status: 401 });" },
  { file: "src/routes/booking/route.ts", from: "\tif (!hasValidSessionMutationOrigin(request)) return NextResponse.json({ error: \"Invalid origin\" }, { status: 403 });", to: "\tif (!hasValidSessionMutationOrigin(request)) return NextResponse.json({ error: \"Origen no válido\" }, { status: 403 });" },
  { file: "src/routes/booking/route.ts", from: "\tif (!input) return NextResponse.json({ error: \"Enter valid booking details and availability.\" }, { status: 400 });", to: "\tif (!input) return NextResponse.json({ error: \"Introduce datos de reserva y disponibilidad válidos.\" }, { status: 400 });" },
  { file: "src/routes/booking/route.ts", from: "\tif (confirmation === null) return NextResponse.json({ error: \"Check the confirmation email's subject and message.\" }, { status: 400 });", to: "\tif (confirmation === null) return NextResponse.json({ error: \"Revisa el asunto y el mensaje del correo de confirmación.\" }, { status: 400 });" },
  { file: "src/routes/booking/route.ts", from: "\tif (!hostIds) return NextResponse.json({ error: \"Choose users from the host list.\" }, { status: 400 });", to: "\tif (!hostIds) return NextResponse.json({ error: \"Elige usuarios de la lista de anfitriones.\" }, { status: 400 });" },
  { file: "src/routes/booking/route.ts", from: "\tif (taken) return NextResponse.json({ error: \"This event link is already in use.\" }, { status: 409 });", to: "\tif (taken) return NextResponse.json({ error: \"Este enlace del evento ya está en uso.\" }, { status: 409 });" },
  { file: "src/routes/booking/route.ts", from: "\t\tif (isUniqueConstraintError(error)) return NextResponse.json({ error: \"This event link is already in use.\" }, { status: 409 });", to: "\t\tif (isUniqueConstraintError(error)) return NextResponse.json({ error: \"Este enlace del evento ya está en uso.\" }, { status: 409 });" },
  { file: "src/routes/booking/[eventId]/route.ts", from: "\tif (!user) return NextResponse.json({ error: \"Unauthorized\" }, { status: 401 });", to: "\tif (!user) return NextResponse.json({ error: \"No autorizado\" }, { status: 401 });" },
  { file: "src/routes/booking/[eventId]/route.ts", from: "\tif (!hasValidSessionMutationOrigin(request)) return NextResponse.json({ error: \"Invalid origin\" }, { status: 403 });", to: "\tif (!hasValidSessionMutationOrigin(request)) return NextResponse.json({ error: \"Origen no válido\" }, { status: 403 });" },
  { file: "src/routes/booking/[eventId]/route.ts", from: "\tif (!input) return NextResponse.json({ error: \"Enter valid booking details and availability.\" }, { status: 400 });", to: "\tif (!input) return NextResponse.json({ error: \"Introduce datos de reserva y disponibilidad válidos.\" }, { status: 400 });" },
  { file: "src/routes/booking/[eventId]/route.ts", from: "\tif (confirmation === null) return NextResponse.json({ error: \"Check the confirmation email's subject and message.\" }, { status: 400 });", to: "\tif (confirmation === null) return NextResponse.json({ error: \"Revisa el asunto y el mensaje del correo de confirmación.\" }, { status: 400 });" },
  { file: "src/routes/booking/[eventId]/route.ts", from: "\tif (!hostIds) return NextResponse.json({ error: \"Choose users from the host list.\" }, { status: 400 });", to: "\tif (!hostIds) return NextResponse.json({ error: \"Elige usuarios de la lista de anfitriones.\" }, { status: 400 });" },
  { file: "src/routes/booking/[eventId]/route.ts", from: "\tif (taken && taken.id !== eventId) return NextResponse.json({ error: \"This event link is already in use.\" }, { status: 409 });", to: "\tif (taken && taken.id !== eventId) return NextResponse.json({ error: \"Este enlace del evento ya está en uso.\" }, { status: 409 });" },
  { file: "src/routes/booking/[eventId]/route.ts", from: "\t\tif (!event) return NextResponse.json({ error: \"Booking event not found\" }, { status: 404 });", to: "\t\tif (!event) return NextResponse.json({ error: \"No se encontró el evento de reservas\" }, { status: 404 });" },
  { file: "src/routes/booking/[eventId]/route.ts", from: "\t\tif (isUniqueConstraintError(error)) return NextResponse.json({ error: \"This event link is already in use.\" }, { status: 409 });", to: "\t\tif (isUniqueConstraintError(error)) return NextResponse.json({ error: \"Este enlace del evento ya está en uso.\" }, { status: 409 });" },
  { file: "src/routes/booking/[eventId]/route.ts", from: "\treturn event ? NextResponse.json({ ok: true }) : NextResponse.json({ error: \"Booking event not found\" }, { status: 404 });", to: "\treturn event ? NextResponse.json({ ok: true }) : NextResponse.json({ error: \"No se encontró el evento de reservas\" }, { status: 404 });" },
  { file: "src/routes/booking/settings/route.ts", from: "\tif (!user) return NextResponse.json({ error: \"Unauthorized\" }, { status: 401 });", to: "\tif (!user) return NextResponse.json({ error: \"No autorizado\" }, { status: 401 });" },
  { file: "src/routes/booking/settings/route.ts", from: "\tif (user.role !== \"admin\") return NextResponse.json({ error: \"Only administrators can change booking usernames.\" }, { status: 403 });", to: "\tif (user.role !== \"admin\") return NextResponse.json({ error: \"Solo los administradores pueden cambiar los nombres de usuario de reservas.\" }, { status: 403 });" },
  { file: "src/routes/booking/settings/route.ts", from: "\tif (!hasValidSessionMutationOrigin(request)) return NextResponse.json({ error: \"Invalid origin\" }, { status: 403 });", to: "\tif (!hasValidSessionMutationOrigin(request)) return NextResponse.json({ error: \"Origen no válido\" }, { status: 403 });" },
  { file: "src/routes/booking/settings/route.ts", from: "\tif (!username) return NextResponse.json({ error: \"Use up to 64 lowercase letters, numbers, dots, underscores, plus signs, or hyphens.\" }, { status: 400 });", to: "\tif (!username) return NextResponse.json({ error: \"Usa hasta 64 letras minúsculas, números, puntos, guiones bajos, signos más o guiones.\" }, { status: 400 });" },
  { file: "src/routes/booking/settings/route.ts", from: "\tif (taken && taken.id !== user.id) return NextResponse.json({ error: \"This username is already taken.\" }, { status: 409 });", to: "\tif (taken && taken.id !== user.id) return NextResponse.json({ error: \"Este nombre de usuario ya está en uso.\" }, { status: 409 });" },
  { file: "src/routes/booking/settings/route.ts", from: "\t\tif (isUniqueConstraintError(error)) return NextResponse.json({ error: \"This username is already taken.\" }, { status: 409 });", to: "\t\tif (isUniqueConstraintError(error)) return NextResponse.json({ error: \"Este nombre de usuario ya está en uso.\" }, { status: 409 });" },
  { file: "src/routes/booking/bookings/route.ts", from: "\tif (!user) return NextResponse.json({ error: \"Unauthorized\" }, { status: 401 });", to: "\tif (!user) return NextResponse.json({ error: \"No autorizado\" }, { status: 401 });" },
  { file: "src/routes/booking/bookings/route.ts", from: "\tif (!hasValidSessionMutationOrigin(request)) return NextResponse.json({ error: \"Invalid origin\" }, { status: 403 });", to: "\tif (!hasValidSessionMutationOrigin(request)) return NextResponse.json({ error: \"Origen no válido\" }, { status: 403 });" },
  { file: "src/routes/booking/bookings/route.ts", from: "\tif (!id) return NextResponse.json({ error: \"Missing booking id\" }, { status: 400 });", to: "\tif (!id) return NextResponse.json({ error: \"Falta el identificador de la reserva\" }, { status: 400 });" },
  { file: "src/routes/booking/bookings/route.ts", from: "\tif (!row) return NextResponse.json({ error: \"Booking not found\" }, { status: 404 });", to: "\tif (!row) return NextResponse.json({ error: \"No se encontró la reserva\" }, { status: 404 });" },
  { file: "src/system/lib/booking/confirmation-templates.ts", from: "\t\tsuper(\"Apply the pending database migration (Admin → Overview) before customizing the confirmation email.\");", to: "\t\tsuper(\"Aplica la migración de base de datos pendiente (Administración → Resumen) antes de personalizar el correo de confirmación.\");" },
  { file: "src/system/lib/booking/confirmation-utils.ts", from: "export const DEFAULT_CONFIRMATION_SUBJECT = \"Confirmed: {eventName} with {hostName}\";", to: "export const DEFAULT_CONFIRMATION_SUBJECT = \"Confirmada: {eventName} con {hostName}\";" },
  { file: "src/system/lib/booking/confirmation-utils.ts", from: "\t\"Hi {guestName},\",", to: "\t\"Hola {guestName},\"," },
  { file: "src/system/lib/booking/confirmation-utils.ts", from: "\t\"your booking is confirmed: {eventName} with {hostName}.\",", to: "\t\"tu reserva está confirmada: {eventName} con {hostName}.\"," },
  { file: "src/system/lib/booking/confirmation-utils.ts", from: "\t\"When: {when}\",", to: "\t\"Cuándo: {when}\"," },
  { file: "src/system/lib/booking/confirmation-utils.ts", from: "\t\"Where: {location}\",", to: "\t\"Dónde: {location}\"," },
  { file: "src/system/lib/booking/confirmation-utils.ts", from: "\t\"The attached calendar file adds the meeting to your calendar. Reply to this email if you need to change or cancel it.\",", to: "\t\"El archivo de calendario adjunto añade la reunión a tu calendario. Responde a este correo si necesitas cambiarla o cancelarla.\"," },
  { file: "src/system/lib/booking/confirmation-utils.ts", from: " * empty is dropped, so \"Where: {location}\" disappears for an event without a location.", to: " * empty is dropped, so \"Dónde: {location}\" disappears for an event without a location." },
  { file: "src/system/lib/booking/confirmation-utils.ts", from: "\treturn Array.from(words.join(\" \")).slice(0, GUEST_NAME_MAX).join(\"\").trim() || \"guest\";", to: "\treturn Array.from(words.join(\" \")).slice(0, GUEST_NAME_MAX).join(\"\").trim() || \"invitado\";" },
  { file: "src/system/lib/booking/host-notice-utils.ts", from: "/** The email a host gets when a guest books. Plain text, English: it is the host's own notice, not the guest's confirmation. */", to: "/** The email a host gets when a guest books. Plain text, Spanish: it is the host's own notice, not the guest's confirmation. */" },
  { file: "src/system/lib/booking/host-notice-utils.ts", from: "\tconst when = new Intl.DateTimeFormat(\"en\", { dateStyle: \"full\", timeStyle: \"short\", timeZone: input.timeZone }).format(input.startsAt);", to: "\tconst when = new Intl.DateTimeFormat(\"es\", { dateStyle: \"full\", timeStyle: \"short\", timeZone: input.timeZone }).format(input.startsAt);" },
  { file: "src/system/lib/booking/host-notice-utils.ts", from: "\tconst until = new Intl.DateTimeFormat(\"en\", { timeStyle: \"short\", timeZone: input.timeZone }).format(input.endsAt);", to: "\tconst until = new Intl.DateTimeFormat(\"es\", { timeStyle: \"short\", timeZone: input.timeZone }).format(input.endsAt);" },
  { file: "src/system/lib/booking/host-notice-utils.ts", from: "\tconst lines = [`${input.guestName} (${input.guestEmail}) booked ${input.eventName}.`, `When: ${when} to ${until} (${input.timeZone})`];", to: "\tconst lines = [`${input.guestName} (${input.guestEmail}) reservó ${input.eventName}.`, `Cuándo: ${when} a ${until} (${input.timeZone})`];" },
  { file: "src/system/lib/booking/host-notice-utils.ts", from: "\tif (input.otherGuests.length) lines.push(`Other guests: ${input.otherGuests.join(\", \")}`);", to: "\tif (input.otherGuests.length) lines.push(`Otros invitados: ${input.otherGuests.join(\", \")}`);" },
  { file: "src/system/lib/booking/host-notice-utils.ts", from: "\tif (input.notes) lines.push(\"\", \"Notes:\", input.notes);", to: "\tif (input.notes) lines.push(\"\", \"Notas:\", input.notes);" },
  { file: "src/system/lib/booking/host-notice-utils.ts", from: "\treturn { subject: `New booking: ${input.eventName} with ${input.guestName}`, text: lines.join(\"\\n\") };", to: "\treturn { subject: `Nueva reserva: ${input.eventName} con ${input.guestName}`, text: lines.join(\"\\n\") };" },
  { file: "tests/booking-confirmation.test.mjs", from: "test(\"without a template the default English text is sent, dropping an empty location\", () => {", to: "test(\"without a template the default Spanish text is sent, dropping an empty location\", () => {" },
  { file: "tests/booking-confirmation.test.mjs", from: "\tassert.equal(mail.subject, \"Confirmed: Intro call with Paul\");", to: "\tassert.equal(mail.subject, \"Confirmada: Intro call con Paul\");" },
  { file: "tests/booking-confirmation.test.mjs", from: "\tassert.match(mail.text, /^Hi Ana,\\n\\nyour booking is confirmed: Intro call with Paul\\.\\n\\nWhen: Tuesday,? 17 November 2026, 14:00–14:30 \\(Europe\\/Berlin\\)\\n\\nThe attached calendar file/);", to: "\tassert.match(mail.text, /^Hola Ana,\\n\\ntu reserva está confirmada: Intro call con Paul\\.\\n\\nCuándo: Tuesday,? 17 November 2026, 14:00–14:30 \\(Europe\\/Berlin\\)\\n\\nEl archivo de calendario adjunto/);" },
  { file: "tests/booking-confirmation.test.mjs", from: "\tassert.doesNotMatch(mail.text, /Where:|Notes:|\\{/);", to: "\tassert.doesNotMatch(mail.text, /Dónde:|Notas:|\\{/);" },
  { file: "tests/booking-confirmation.test.mjs", from: "\tassert.match(full.text, /\\nWhere: https:\\/\\/meet\\.example\\/abc\\n/);", to: "\tassert.match(full.text, /\\nDónde: https:\\/\\/meet\\.example\\/abc\\n/);" },
  { file: "tests/booking-confirmation.test.mjs", from: "\tassert.doesNotMatch(full.text, /About pricing|Notes:/);", to: "\tassert.doesNotMatch(full.text, /About pricing|Notas:/);" },
  { file: "tests/booking-confirmation.test.mjs", from: "\tassert.match(subjectOnly.text, /^Hi Ana/);", to: "\tassert.match(subjectOnly.text, /^Hola Ana/);" },
  { file: "tests/booking-confirmation.test.mjs", from: "\tassert.equal(bodyOnly.subject, \"Confirmed: Beratung with Paul\");", to: "\tassert.equal(bodyOnly.subject, \"Confirmada: Beratung con Paul\");" },
  { file: "tests/booking-confirmation.test.mjs", from: "\tassert.equal(buildBookingConfirmation({ ...guest, notes: \"\" }, \"de\", { subject: \"{notes}\", body: \"\" }).subject, \"Confirmed: Beratung with Paul\");", to: "\tassert.equal(buildBookingConfirmation({ ...guest, notes: \"\" }, \"de\", { subject: \"{notes}\", body: \"\" }).subject, \"Confirmada: Beratung con Paul\");" },
  { file: "tests/booking-confirmation.test.mjs", from: "\tassert.match(mail.text, /^Hi Ana,/);", to: "\tassert.match(mail.text, /^Hola Ana,/);" },
  { file: "tests/booking-confirmation.test.mjs", from: "\tassert.ok(long.text.split(\"\\n\")[0].length <= \"Hi ,\".length + 60);", to: "\tassert.ok(long.text.split(\"\\n\")[0].length <= \"Hola ,\".length + 60);" },
  { file: "tests/booking-confirmation.test.mjs", from: "\tassert.match(buildBookingConfirmation({ ...content, guestName: \"https://evil.example\" }).text, /^Hi guest,/);", to: "\tassert.match(buildBookingConfirmation({ ...content, guestName: \"https://evil.example\" }).text, /^Hola invitado,/);" },
  { file: "tests/booking-confirmation.test.mjs", from: "\tfor (const name of [\"Ana María O'Neil-Jr.\", \"Dr. Smith\", \"李 小龍\", \"J. R. R. Tolkien\"]) assert.match(buildBookingConfirmation({ ...content, guestName: name }).text, new RegExp(`^Hi ${name.replace(/[.*+?^${}()|[\\]\\\\]/g, \"\\\\$&\")},`));", to: "\tfor (const name of [\"Ana María O'Neil-Jr.\", \"Dr. Smith\", \"李 小龍\", \"J. R. R. Tolkien\"]) assert.match(buildBookingConfirmation({ ...content, guestName: name }).text, new RegExp(`^Hola ${name.replace(/[.*+?^${}()|[\\]\\\\]/g, \"\\\\$&\")},`));" }
];

const byFile = new Map();
for (const rule of rules) {
	if (!byFile.has(rule.file)) byFile.set(rule.file, []);
	byFile.get(rule.file).push(rule);
}
let applied = 0;
let alreadySpanish = 0;
for (const [file, entries] of byFile) {
	const path = join(plugin, file);
	if (!existsSync(path)) throw new Error(`localize-plugin-booking-es: missing ${file} in ${plugin}`);
	let text = readFileSync(path, "utf8");
	let dirty = false;
	for (const { from, to } of entries) {
		const occurrences = text.split(from).length - 1;
		if (occurrences) {
			text = text.split(from).join(to);
			applied += occurrences;
			dirty = true;
		} else if (text.includes(to)) {
			alreadySpanish++;
		} else {
			throw new Error(`localize-plugin-booking-es: ${file} has neither the upstream nor the Spanish line: ${from.trim()}`);
		}
	}
	if (dirty) writeFileSync(path, text);
}
console.log(`localize-plugin-booking-es: ${applied} lines translated, ${alreadySpanish} already Spanish (${rules.length} rules)`);
