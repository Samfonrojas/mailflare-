# SPEC_addenda2 — correcciones tras los gates (no commitear, no push)

Estos errores son reales, salidos de `tsc` y `node --test tests/booking-*.test.mjs`. Corrígelos con cambios mínimos. NO toques la lógica del conteo `written.length !== hostIds.length` de `src/lib/booking/create.ts` (fix de D1 `meta.changes`), NO toques migraciones/bundles/journals/snapshots, NO modifiques tests existentes.

1. `src/app/(calendar)/booking/types.d.ts`: haz `capacity?: number` en `BookingEvent` (los eventos plantilla de `default-events.ts` no tienen ese campo). `formFromEvent` y `availabilityLabel` ya usan `?? 1`.

2. `src/app/book/[userId]/[eventId]/utils.ts`: cambia la firma de `localDateForSlot(slot: BookingSlot, timeZone: string)` a `localDateForSlot(slot: { startsAt: string }, timeZone: string)`. La función solo lee `slot.startsAt`; los cuatro errores TS en `page.tsx` vienen de objetos parciales pasados a esa función. No cambies nada más en ese archivo ni en `page.tsx`.

3. `src/lib/booking/create.ts`: los tests antiguos usan un `bookingEvent` con `id: "evt1"` pero NO insertan fila en `booking_events`; hoy el `INSERT ... SELECT ... WHERE ... capacity` no inserta reserva y la función devuelve `false`, rompiendo dos tests. Haz que, cuando `event.id` exista, primero se consulte `select({ capacity: bookingEvents.capacity }).from(bookingEvents).where(eq(bookingEvents.id, event.id)).limit(1)` y solo se intente la reserva si esa fila existe; si no existe, se omite la reserva como en los eventos sin id. Usa la capacidad leída de la fila (validando entero >= 1, fallback 1) para la condición `sameEventSeats` del insert de calendario. Mantén intacto el bloque final que cuenta las filas escritas con `written.length !== hostIds.length` y borra la reserva en las ramas de fallo.

4. `src/lib/booking/slots.ts` en `remainingSeats`: `sameEventSeats` devuelve una fila por HOST por booking (un evento con 2 hosts genera 2 filas de calendario para la misma reserva), así que `marked = seats.length` descuenta de más. Cuenta las reservas marcadas como el MÁXIMO de filas por `hostId` (agrupa por `hostId`, usa `""` si falta); mantén `Math.max(0, capacity - Math.max(marked, stored))` y el resto de la función igual.

5. No ejecutes gates ni build.
