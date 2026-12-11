"use client";

/**
 * El calendario anual de «Cambios por fecha» se retiró del editor: ya no consulta ni escribe
 * bloqueos. Los endpoints y las tablas de booking_blocks quedan intactos.
 */
export function AvailabilityYearDialog(_props: {
	open?: boolean;
	onOpenChange?: (open: boolean) => void;
	eventId?: string | null;
	form?: unknown;
	currentUserId?: string;
	onChange?: (form: unknown) => void;
	onBlocksChanged?: () => void;
}): null {
	void _props;
	return null;
}
