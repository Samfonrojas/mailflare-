"use client";

// El Booking del fork vive en el núcleo; esta ruta pública lo renderiza directamente
// en lugar de depender del complemento app-booking, que no forma parte de este build.
import PublicBookingListPage from "@/app/book/[userId]/page";

export default function Page() {
	return <PublicBookingListPage />;
}
