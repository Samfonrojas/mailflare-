"use client";

import { useMemo } from "react";
import clsx from "clsx";
import { Button, zLayer } from "@/design-system";
import { useLanguage } from "@/components/language-provider";
import { normalizeCalendarColor } from "@/lib/calendar/colors";
import { formatUserDate } from "@/lib/time/utils";
import { addDays, dateKey, EVENT_COLOR_CLASSES, formatEventRange, isPendingInvite, monthGridDates, PAST_EVENT_COLOR_CLASSES, PENDING_EVENT_CLASSES } from "./utils";
import type { CalendarEvent } from "./types";

const MAX_VISIBLE = 3;

type MonthGridProps = {
	month: Date;
	today: Date;
	events: CalendarEvent[];
	currentTime: number;
	onSelectDay: (day: Date) => void;
	onOpenDay: (day: Date) => void;
	onEdit: (event: CalendarEvent) => void;
};

export function MonthGrid({ month, today, events, currentTime, onSelectDay, onOpenDay, onEdit }: MonthGridProps) {
	const { t } = useLanguage();
	const dates = useMemo(() => monthGridDates(month), [month]);
	const monthKey = dateKey(month).slice(0, 7);
	const todayKey = dateKey(today);
	const byDay = useMemo(() => {
		const map = new Map<string, CalendarEvent[]>();
		for (const day of dates) {
			const next = addDays(day, 1);
			const list = events
				.filter((event) => new Date(event.startsAt) < next && new Date(event.endsAt) > day)
				.sort((a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime());
			map.set(dateKey(day), list);
		}
		return map;
	}, [dates, events]);

	return (
		<div className="flex min-h-full min-w-xl flex-col">
			<div className={clsx(zLayer.menu, "sticky top-0 grid grid-cols-7 border-b border-line bg-surface")}>
				{([0, 1, 2, 3, 4, 5, 6] as const).map((weekday) => (
					<span key={weekday} className="px-2 py-2 text-xs font-medium text-fg-body">{t(`calendar.weekdayShort.${weekday}`)}</span>
				))}
			</div>
			<div className="grid flex-1 grid-cols-7 grid-rows-6">
				{dates.map((day) => {
					const key = dateKey(day);
					const list = byDay.get(key) ?? [];
					const outside = key.slice(0, 7) !== monthKey;
					const extra = list.length - MAX_VISIBLE;
					return (
						<div key={key} className="relative min-h-28 border-b border-l border-line-subtle p-1">
							<Button type="button" variant="ghost" size="icon" aria-label={t("calendar.addEventOn", { date: formatUserDate(day, { dateStyle: "short" }) })} onClick={() => onSelectDay(day)} className="absolute inset-0 z-0 h-full w-full cursor-crosshair rounded-xl p-0" />
							<Button type="button" variant="ghost" size="sm" onClick={() => onOpenDay(day)} className={clsx("relative mx-auto mb-1 h-7 w-7 rounded-full p-0 text-sm font-medium hover:bg-surface-muted",
								key === todayKey ? "bg-primary text-on-fill hover:bg-primary" : outside ? "text-fg-muted" : "text-fg")}>
								{formatUserDate(day, { day: "numeric" })}
							</Button>
							<div className="relative space-y-0.5">
								{list.slice(0, MAX_VISIBLE).map((event) => {
									const color = normalizeCalendarColor(event.color);
									const past = new Date(event.endsAt).getTime() <= currentTime;
									return (
										<Button key={`${event.id}-${event.startsAt}`} type="button" variant="ghost" size="sm" onClick={() => onEdit(event)} title={`${event.title} · ${formatEventRange(event)}`}
											className={clsx("block h-auto w-full justify-start truncate rounded-md px-1.5 py-0.5 text-left text-xs font-medium hover:brightness-95", isPendingInvite(event) ? PENDING_EVENT_CLASSES : past ? PAST_EVENT_COLOR_CLASSES[color] : EVENT_COLOR_CLASSES[color])}>
											{event.title}
										</Button>
									);
								})}
								{extra > 0 && (
									<Button type="button" variant="ghost" size="sm" onClick={() => onOpenDay(day)} className="block h-auto w-full justify-start rounded-md px-1.5 py-0.5 text-left text-xs font-medium text-fg-body hover:bg-surface-muted">
										{t("calendar.moreEvents", { count: extra })}
									</Button>
								)}
							</div>
						</div>
					);
				})}
			</div>
		</div>
	);
}
