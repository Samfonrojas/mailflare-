# SPEC_addenda3 — último ajuste de tipos (no commitear, no push)

`npm exec tsc -- --noEmit -p tsconfig.json` aún reporta 4 errores en `src/app/book/[userId]/[eventId]/page.tsx` porque la firma `localDateForSlot(slot: { startsAt: string }, timeZone: string)` rechaza propiedades extra en los literales (`endsAt`, `localDate`, `time`).

Cambia SOLO esa firma en `src/app/book/[userId]/[eventId]/utils.ts` a:

`export function localDateForSlot(slot: Partial<BookingSlot> & { startsAt: string }, timeZone: string): string`

`BookingSlot` ya está importado en ese archivo. No cambies el cuerpo de la función, ni otros archivos. No ejecutes gates, no commitees, no hagas push.
