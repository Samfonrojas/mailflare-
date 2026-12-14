"use client";

// El Booking del fork vive en el núcleo; esta ruta pública lo renderiza directamente
// en lugar de depender del complemento app-booking, que no forma parte de este build.
import PublicBookingEventPage from "@/app/book/[userId]/[eventId]/page";

export default function Page() {
	return <PublicBookingEventPage />;
}
