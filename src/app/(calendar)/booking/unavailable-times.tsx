"use client";

/**
 * El panel de reservas ya no ofrece «Horas no disponibles». Los endpoints y las filas de
 * booking_blocks siguen intactos; este componente se conserva inerte por compatibilidad.
 */
export function UnavailableTimesDialog(_props: {
	open?: boolean;
	onOpenChange?: (open: boolean) => void;
	onChanged?: () => void;
}): null {
	void _props;
	return null;
}
