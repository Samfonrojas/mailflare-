"use client";

import { Fragment, memo, useMemo } from "react";
import type { DragEvent, PointerEvent as ReactPointerEvent } from "react";
import clsx from "clsx";
import { Button } from "@/design-system";
import { useLanguage } from "@/components/language-provider";
import { normalizeCalendarColor } from "@/lib/calendar/colors";
import { bookingEventIdFromRow } from "@/lib/booking/markers";
import { addDays, dateKey, EVENT_COLOR_CLASSES, eventPosition, formatEventRange, isPendingInvite, PAST_EVENT_COLOR_CLASSES, PENDING_EVENT_CLASSES } from "./utils";
import type { CalendarEvent, EventResizeEdge } from "./types";
import type { DayEventsProps } from "./day-events-types";

type PositionedEvent = {
	event: CalendarEvent;
	position: { top: number; height: number };
	color: ReturnType<typeof normalizeCalendarColor>;
	range: string;
	canResizeStart: boolean;
	canResizeEnd: boolean;
	column: number;
	columns: number;
};

function attendeeEmails(value: string | null | undefined): string[] {
	try {
		const parsed: unknown = JSON.parse(value ?? "[]");
		return Array.isArray(parsed) ? parsed.filter((email): email is string => typeof email === "string") : [];
	} catch {
		return [];
	}
}

/** Las reservas de una misma franja se muestran como un solo bloque, con todos los invitados unidos. */
function groupBookingEvents(events: CalendarEvent[]): CalendarEvent[] {
	const grouped = new Map<string, CalendarEvent>();
	const rest: CalendarEvent[] = [];
	for (const event of events) {
		const bookingId = bookingEventIdFromRow(event);
		const legacyBooking = !bookingId && (event.description ?? "").startsWith("Reservado por ");
		if (!bookingId && !legacyBooking) {
			rest.push(event);
			continue;
		}
		const key = `${event.startsAt}|${event.endsAt}|${bookingId ?? event.title.replace(/ con .+$/, "")}`;
		const first = grouped.get(key);
		if (!first) {
			grouped.set(key, event);
			continue;
		}
		const attendees = [...new Set([...attendeeEmails(first.attendees), ...attendeeEmails(event.attendees)])];
		const baseTitle = first.title.replace(/ · \d+ personas$/, "").replace(/ con .+$/, "");
		grouped.set(key, {
			...first,
			attendees: JSON.stringify(attendees),
			title: attendees.length > 1 ? `${baseTitle} · ${attendees.length} personas` : first.title,
		});
	}
	return [...rest, ...grouped.values()];
}

// Memoized so pointer-move / drag-over preview updates in the page do not
// recompute positions (timezone math) and re-render every event block.
function DayEventsImpl({ day, events, currentTime, busy, activeEventId, onEdit, onDragStart, onDragEnd, onResizeStart, onResizeMove, onResizeEnd, onResizeCancel }: DayEventsProps) {
	const { t } = useLanguage();
	const nextDay = useMemo(() => addDays(day, 1), [day]);
	const items = useMemo(() => {
		const visible = groupBookingEvents(events).flatMap((event) => {
			if (!(new Date(event.startsAt) < nextDay && new Date(event.endsAt) > day)) return [];
			const position = eventPosition(event, day);
			if (!position) return [];
			return [{
				event,
				position,
				color: normalizeCalendarColor(event.color),
				range: formatEventRange(event),
				canResizeStart: dateKey(new Date(event.startsAt)) === dateKey(day),
				canResizeEnd: new Date(event.endsAt).getTime() <= nextDay.getTime(),
			}];
		});
		// Se ordena por posición vertical para agrupar los eventos que coinciden en la cuadrícula.
		visible.sort((a, b) => a.position.top - b.position.top || b.position.height - a.position.height);
		const laidOut: PositionedEvent[] = [];
		let cluster: typeof visible = [];
		let clusterEnd = 0;
		const placeCluster = () => {
			if (!cluster.length) return;
			const columnEnds: number[] = [];
			const slots: number[] = [];
			for (const item of cluster) {
				const end = item.position.top + item.position.height;
				let slot = columnEnds.findIndex((columnEnd) => columnEnd <= item.position.top + 0.5);
				if (slot < 0) {
					slot = columnEnds.length;
					columnEnds.push(end);
				} else {
					columnEnds[slot] = end;
				}
				slots.push(slot);
			}
			const columns = columnEnds.length;
			cluster.forEach((item, index) => laidOut.push({ ...item, column: slots[index], columns }));
			cluster = [];
		};
		for (const item of visible) {
			if (cluster.length && item.position.top >= clusterEnd - 0.5) placeCluster();
			cluster.push(item);
			clusterEnd = Math.max(clusterEnd, item.position.top + item.position.height);
		}
		placeCluster();
		return laidOut;
	}, [events, day, nextDay]);

	return (
		<>
			{items.map(({ event, position, color, range, canResizeStart, canResizeEnd, column, columns }) => {
				const isPastEvent = new Date(event.endsAt).getTime() <= currentTime;
				const edges = (["start", "end"] as const).filter((edge) => edge === "start" ? canResizeStart : canResizeEnd);
				// Keep the grab zone inside the event so it never steals clicks from neighbours.
				const handleHeight = Math.max(4, Math.min(10, position.height / 3));
				// Cada evento ocupa su propia columna dentro del grupo de solapes, con márgenes fijos.
				const columnStyle = { left: `calc(${(column * 100) / columns}% + 0.25rem)`, width: `calc(${100 / columns}% - 0.5rem)` };
				const compact = columns > 1;
				return (
					<Fragment key={event.id}>
						<Button type="button" variant="ghost" size="icon" draggable={!busy && !isPendingInvite(event)} onClick={() => onEdit(event)}
							onDragStart={(dragEvent: DragEvent<HTMLButtonElement>) => onDragStart(dragEvent, event)}
							onDragEnd={onDragEnd}
							title={`${event.title} · ${range}`}
							className={clsx("absolute flex h-auto min-w-0 cursor-move flex-col items-start justify-start overflow-hidden rounded-xl text-left hover:brightness-95", position.height >= 20 ? "py-1.5" : "py-0", compact ? "pl-2.5 pr-1" : "pl-4 pr-2", isPendingInvite(event) ? PENDING_EVENT_CLASSES : isPastEvent ? PAST_EVENT_COLOR_CLASSES[color] : EVENT_COLOR_CLASSES[color], activeEventId === event.id && "opacity-40")}
							style={{ ...columnStyle, top: position.top, height: position.height }}>
							<span className="absolute top-1 left-1 block h-[calc(100%-8px)] w-1 rounded-xl bg-current" />
							{position.height >= 15 && <span className="block w-full truncate text-sm font-semibold leading-4">{event.title}</span>}
							{position.height >= 34 && !compact && <span className="block w-full truncate text-xs leading-4 opacity-90">{range}</span>}
						</Button>
						{!isPendingInvite(event) && edges.map((edge: EventResizeEdge) => (
							<Button key={edge} type="button" variant="ghost" size="icon" draggable={false}
								aria-label={t(edge === "start" ? "calendar.resizeEdge.start" : "calendar.resizeEdge.end", { title: event.title })}
								onPointerDown={(pointerEvent: ReactPointerEvent<HTMLButtonElement>) => onResizeStart(pointerEvent, event, day, edge)}
								onPointerMove={onResizeMove}
								onPointerUp={onResizeEnd}
								onPointerCancel={onResizeCancel}
								onClick={(clickEvent) => clickEvent.stopPropagation()}
								className="absolute h-auto min-w-0 cursor-ns-resize touch-none rounded-md bg-transparent p-0 focus-visible:outline-2 focus-visible:outline-focus"
								style={{ ...columnStyle, height: handleHeight, top: edge === "start" ? position.top : position.top + position.height - handleHeight }} />
						))}
					</Fragment>
				);
			})}
		</>
	);
}

export const DayEvents = memo(DayEventsImpl);
export type { CalendarEvent };
