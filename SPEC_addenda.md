# SPEC_addenda — arreglos finales (no commitear, no push)

Trabaja solo en este repo. No modifiques `src/lib/booking/create.ts` (el fix de `meta.changes` ya está bien). No commitees ni hagas push. No toques migraciones, bundles, journals ni snapshots salvo lo indicado aquí.

1. `src/lib/booking/availability.ts`: hay un `}` sobrante en la última línea (65). Bórralo. La función `reservationCounts` debe terminar en la línea 64.

2. Faltan claves i18n usadas por el diff actual. Añade EXACTAMENTE estas 10 claves (sin cambiar ninguna otra línea de contenido; mantén indentación con tabuladores y comas) a `src/lib/i18n/en.json` y a TODOS los `public/locales/*.json` (33 archivos), insertándolas justo antes del `}` final; ponle coma al último par clave/valor existente. En `public/locales/es.json` usa texto español; en los demás catálogos usa el texto inglés (los tests exigen las mismas claves y placeholders en todos). `en.json` (textos ingleses):
   - `"booking.blocks.nth": "Occurrence"`
   - `"booking.blocks.last": "Last"`
   - `"booking.blocks.repeatMonthlyNth": "Monthly on a weekday"`
   - `"booking.editor.capacity": "Seats per slot"`
   - `"booking.editor.capacityHint": "How many guests can book the same time."`
   - `"booking.editor.capacityPerSlot": "{count} seats per slot"`
   - `"booking.editor.differentHours": "Different hours per day"`
   - `"booking.year.selectWeekday": "Select all {day} in this month"`
   - `"public.slotsLeft": "{count} seats left"`
   - `"public.slotFull": "Full"`
   Los placeholders `{count}` y `{day}` deben ser idénticos en todos los catálogos. Español para `public/locales/es.json`: "Ocurrencia", "Último", "Mensual en un día de la semana", "Cupos por horario", "Cuántas personas pueden reservar la misma hora.", "{count} cupos por horario", "Horarios distintos por día", "Seleccionar todos los {day} de este mes", "Quedan {count} cupos", "Lleno".

3. `server/runtime/migrate.ts`: `applyMigrations` ejecuta primero las migraciones del journal y después las no listadas por orden de nombre. Eso hace que `0112_booking_capacity.sql` (`ALTER TABLE booking_events ...`) corra antes que `0049_add_booking_events.sql` (no listado en el journal) y falle con `no such table: booking_events`. Corrige SOLO el orden en memoria: después de construir `names`, ordénalo por el prefijo numérico del nombre de archivo (todos empiezan con `NNNN_`), sin tocar el journal ni los archivos SQL. No cambies nada más de este archivo.

4. Crea `tests/booking-capacity.test.mjs` siguiendo el patrón de `tests/booking-create.test.mjs` (esbuild con `stdin`, `SqliteDatabase`, `applyMigrations`). Exporta también `computeBookingSlots` desde `./src/lib/booking/slots.ts`. La BD de prueba necesita un usuario host y una fila en `booking_events` (inserta explícitamente `id`, `user_id`, `name`, `slug`, `host_ids`, `duration_minutes`, `start_time`, `end_time`, `time_ranges`, `weekdays`, `time_zone`, `capacity`, `created_at`, `updated_at`; usa `start_time` `'10:00'`, `end_time` `'11:00'`, `time_ranges` `[{"startTime":"10:00","endTime":"11:00"}]`, `weekdays` `[2]` y una fecha posterior como `2030-01-08T10:00:00Z`). Prueba con `node:assert/strict`:
   - capacity por defecto 1: el primer booking se acepta y el segundo se rechaza.
   - capacity 3: se aceptan 3 bookings seguidos y se rechaza el 4º; verifica que hay 3 filas en `booking_reservations` para ese `starts_at`.
   - `computeBookingSlots`: con `reserved` vacío el slot aparece con `remaining: 3` y `capacity: 3`; con un mapa que cuenta 1 reserva queda `remaining: 2`; con 3 reservas el slot desaparece. Usa `now` fijo (`2030-01-01T00:00:00.000Z`), reglas por defecto (`{ bufferBeforeMinutes:0, bufferAfterMinutes:0, minNoticeMinutes:0, maxDaysAhead:365, maxPerDay:null, availabilityMode:"weekly" }`) y `event` con `id`, `hostIds:["host"]`, `timeRanges`, `weekdays: [2]`, `timeZone:"UTC"`, `capacity:3`, `durationMinutes:60`, `name`, etc.
   No modifiques otros tests existentes.

5. No ejecutes gates ni build; solo escribe los archivos.
