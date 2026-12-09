# Implementación booking + cupos (spec de trabajo, dentro del repo)

Base: `samfork/feat/booking-responsive-official` @ `cb21af3054e9f8e9e641bf6ce116a94018cdc54a`.
Rama de trabajo: `feat/booking-capacity`. Sin commit ni push. No borrar nada. No tocar `hermes-mcp`.

La base ya incluye Discussion 570 (slot engine, rules, overrides, year view) y la parte B de 572 (responsive booking links). No duplicar eso.

## Parte 1 — Discussion 572, parte A (cuatro features)

Referencia autoritativa: commit `344fbcf` de `samfork/feat/booking-per-day-hours` (、`git show 344fbcf`). Portar su lógica a esta base (la base tiene responsive + cambios de main posteriores; NO hacer merge de la rama completa). Si algo ya está en la base, no duplicarlo.

1. **Horas base por día de la semana.** `time_ranges` sigue siendo JSON en `booking_events`; aceptar además la forma `{ "timeRanges": [...], "weekdayRanges": { "0": [...], ... } }`. Legado = array plano, sigue funcionando. Helpers en `src/lib/booking/utils.ts`: `parseBookingWeeklyRanges`, `parseBookingWeekdayRanges`, `serializeBookingWeeklyRanges`, `parseBookingWeekdayRangesInput`. `BookingWeekdayRanges = Record<number, BookingTimeRange[]>`, `weekdayRanges?` en `BookingEventRecord` y `BookingForm`. `rangesForDay` en `slots.ts` usa `event.weekdayRanges?.[weekday] ?? event.timeRanges`. Editor: permitir horarios distintos por día (UI compacta y responsive); `formFromEvent`/`emptyBookingForm` rellenan `weekdayRanges`; API PATCH/POST validan y serializan con `serializeBookingWeeklyRanges`.
2. **Recurrencia por semana del mes.** `booking_blocks.repeat` gana `"monthly-nth"`; `nth` 1..5 o -1 (último) se guarda empaquetado en la columna `weekdays` existente como `{"weekdays":[n],"nth":k}` (legacy = array plano). Helpers `nthWeekdayMatches`, `bookingBlockAppliesOnDate`, `parseBookingBlockWeekdays`, `serializeBookingBlockWeekdays` en `blocks-utils.ts`. `slots.ts` usa `bookingBlockAppliesOnDate`. UI de time off: selector de repetición mensual + día de semana + nth.
3. **Selección múltiple/agrupada de días** en `availability-year.tsx`: Ctrl/Cmd-click alterna días no contiguos; Shift-click sigue haciendo rango.
4. **Clic en nombre del mes** en vista de año selecciona todos los días del mes (incluidos futuros) y los marca no laborables.

Añadir las claves de traducción nuevas en `public/locales/*.json` y `src/lib/i18n/en.json` (usar el patrón de 344fbcf; mantener indentación con tabs y comas correctas). Añadir tests de slot-logic al estilo de `tests/booking-availability-rules.test.mjs`.

## Parte 2 — Cupos / reservas grupales

### Datos
- `booking_events.capacity` entero `NOT NULL DEFAULT 1` (nueva migración D1 `drizzle/migrations/0112_booking_capacity.sql`; `--> statement-breakpoint` entre statements). Columna en `src/db/schema/index.ts`.
- Tabla nueva `booking_reservations`: `id text PK`, `event_id text NOT NULL` FK cascade a `booking_events`, `starts_at integer NOT NULL` (segundos Unix), `created_at integer NOT NULL`. Índice `(event_id, starts_at)`. Misma migración. Registrar en listas de backup (`src/lib/backups/table-groups.ts`, `export.ts`, `types.d.ts`) y `src/db/schema/index.ts` export/si aplica.
- Una reserva = un booking exitoso de un slot. Varias personas pueden reservar el mismo `starts_at` hasta `capacity`. Default 1 = comportamiento actual exacto.

### Servidor
- `createBookedCalendarEvents` en `src/lib/booking/create.ts`: antes de insertar eventos de calendario, insertar la reserva con **INSERT ... SELECT ... WHERE** atómico:
  `insert into booking_reservations (id,event_id,starts_at,created_at) select <id>,<eventId>,<startSeconds>,<now> where (select count(*) from booking_reservations where event_id=<eventId> and starts_at=<startSeconds>) < (select capacity from booking_events where id=<eventId>)`.
  Si no inserta fila → devolver `false` (slot lleno) y no escribir calendario. Si luego falla el insert de calendario por conflicto de host, borrar la reserva creada y devolver `false`. Sin `id` de evento (tests antiguos) → saltar reservas, comportamiento actual.
- Con `capacity > 1`, el `where ... count(*) busy = 0` del insert de calendario NO debe contar las filas del mismo booking event en ese slot (marcador `mailflare-booking:<eventId>`); con `capacity = 1` se cuentan como antes. Otros eventos/(time off) siguen bloqueando.
- `computeBookingSlots` y `bookingSlotAllowed` en `slots.ts`: las busy del mismo `bookingEventId === event.id` en el mismo slot no bloquean mientras haya cupo; sí bloquean al llegar a `capacity`. Otros busy siguen bloqueando.
- `BookingSlot` gana `remaining: number` (cupos libres) y `capacity: number`. `availableBookingSlots` calcula el conteo por `startsAt` desde `booking_reservations` (o desde busy marcado, pero reservas es la fuente correcta) y lo pasa a `computeBookingSlots`. GET público devuelve los slots con `remaining`.
- POST público sigue validando que el `startsAt` esté en la lista ofrecida; el insert atómico es la última barrera. Responder 409 cuando esté lleno.

### UI
- Editor: campo numérico "Cupo por horario" (`capacity`) en la sección de reglas, `min=1`, `max=100`, default 1; incluir en `BookingForm`, `formFromEvent`, `emptyBookingForm`, `parseBookingRulesInput`/`ruleFields` (o validación equivalente en `src/lib/booking/rules-utils.ts`), y en la tarjeta de lista de bookings.
- Página pública `src/app/book/[userId]/[eventId]/page.tsx` y tipos `src/app/book/[userId]/types.d.ts`: cada botón de horario muestra cupos restantes (p. ej. `"3 cupos libres"` / `"Lleno"`), deshabilitado si no hay; texto responsive, single-column en móvil. `refreshSlots` ya existe: reutilizar.
- Claves i18n nuevas en `src/lib/i18n/en.json` (y `es.json`). El tipo `TranslationKey` se deriva de en.json: toda clave usada debe existir ahí.

### Tests
- `tests/booking-capacity.test.mjs`: patrón de `tests/booking-create.test.mjs` (esbuild + `SqliteDatabase` + `applyMigrations`). Probar: default 1 rechaza segundo booking; capacity 3 acepta 3 y rechaza el 4º; `computeBookingSlots` ofrece el slot con `remaining` decreciente y lo quita al llenarse.

## Gates (ejecutar de verdad, capturar salida)
- `node_modules/.bin/tsc --noEmit -p tsconfig.json` (o `npm exec tsc -- --noEmit`)
- `node --test tests/booking-*.test.mjs`
- `npm run build` (si falla por entorno, capturar el error real)
- Revisar `git diff` de todos los archivos; arreglar archivos vecinos para que typecheck pase en conjunto.

## Entregable
Cambios sin commitear en `feat/booking-capacity`. `INFORME.md` fuera del repo con base, archivos, decisiones, migración, gates + salida real, qué se usó de OpenCode y pendientes.
