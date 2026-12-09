"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "@/components/icons";
import { useLanguage } from "@/components/language-provider";
import { Alert, Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, Field, Input } from "@/design-system";
import { authFetch } from "@/lib/auth/client";
import { zonedDateFields } from "@/lib/time/utils";
import { bookingBlockAppliesOnDate } from "@/lib/booking/blocks-utils";
import type { BookingBlock } from "@/lib/booking/types";
import type { TranslationKey } from "@/lib/i18n/types";
import type { BookingForm } from "./types";

type SavedBlock = BookingBlock & { id: string; userId: string; label: string };
type DayStatus = "working" | "blocked" | "partial" | "override" | "closed" | "booked";

type AvailabilityYearDialogProps = {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	eventId: string | null;
	form: BookingForm;
	currentUserId: string;
	onChange: (form: BookingForm) => void;
	onBlocksChanged?: () => void;
};

const WEEKLY_HEADERS = [1, 2, 3, 4, 5, 6, 0] as const;

/** One-letter weekday header (Jan 4 2026 is a Sunday), so seven columns fit a small month grid in every language. */
function narrowWeekday(weekday: number): string {
	return new Intl.DateTimeFormat(undefined, { weekday: "narrow", timeZone: "UTC" }).format(new Date(Date.UTC(2026, 0, 4 + weekday)));
}

function addDays(date: string, days: number): string {
	const value = new Date(`${date}T00:00:00Z`);
	value.setUTCDate(value.getUTCDate() + days);
	return value.toISOString().slice(0, 10);
}

function monthDays(month: string): string[] {
	const [year, monthNumber] = month.split("-").map(Number);
	const first = new Date(Date.UTC(year, monthNumber - 1, 1));
	const count = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
	const blanks = (first.getUTCDay() + 6) % 7;
	return [...Array(blanks).fill(""), ...Array.from({ length: count }, (_, index) => `${month}-${String(index + 1).padStart(2, "0")}`)];
}

function blockOnDate(block: BookingBlock, date: string): boolean {
	return bookingBlockAppliesOnDate(block, date);
}

function datesBetween(start: string, end: string): string[] {
	const dates: string[] = [];
	for (let date = start; date <= end && dates.length <= 366; date = addDays(date, 1)) dates.push(date);
	return dates;
}

/** Consecutive dates grouped into inclusive ranges. */
function dateRuns(dates: string[]): Array<{ start: string; end: string }> {
	const runs: Array<{ start: string; end: string }> = [];
	for (const date of [...dates].sort()) {
		const last = runs.at(-1);
		if (last && addDays(last.end, 1) === date) last.end = date;
		else runs.push({ start: date, end: date });
	}
	return runs;
}

const STATUS_CLASSES: Record<DayStatus, string> = {
	working: "bg-accent-tint text-accent-strong",
	blocked: "bg-danger-tint text-danger-strong",
	partial: "bg-warning-tint text-warning",
	override: "bg-success-tint text-success",
	closed: "text-fg-subtle",
	booked: "bg-surface-strong text-fg-muted",
};

const DOT_CLASSES: Record<DayStatus, string> = {
	working: "bg-accent-tint",
	blocked: "bg-danger-tint",
	partial: "bg-warning-tint",
	override: "bg-success-tint",
	closed: "bg-surface-muted",
	booked: "bg-surface-strong",
};

const STATUS_LABELS: Record<DayStatus, TranslationKey> = {
	working: "booking.year.working",
	blocked: "booking.year.blocked",
	partial: "booking.year.partial",
	override: "booking.year.override",
	closed: "booking.year.closed",
	booked: "booking.year.booked",
};

const LEGEND: Array<{ status: DayStatus; key: TranslationKey }> = [
	{ status: "working", key: "booking.year.legend.working" },
	{ status: "blocked", key: "booking.year.legend.blocked" },
	{ status: "partial", key: "booking.year.legend.partial" },
	{ status: "override", key: "booking.year.legend.override" },
	{ status: "booked", key: "booking.year.legend.booked" },
	{ status: "closed", key: "booking.year.legend.closed" },
];

export function AvailabilityYearDialog({ open, onOpenChange, eventId, form, currentUserId, onChange, onBlocksChanged }: AvailabilityYearDialogProps) {
	const { t } = useLanguage();
	const now = new Date();
	const today = zonedDateFields(now, form.timeZone).toISOString().slice(0, 10);
	const [year, setYear] = useState(() => zonedDateFields(now, form.timeZone).getUTCFullYear());
	const [blocks, setBlocks] = useState<SavedBlock[]>([]);
	const [slotDates, setSlotDates] = useState<{ eventId: string | null; dates: Set<string> }>({ eventId: null, dates: new Set() });
	const [selected, setSelected] = useState<string[]>([]);
	const [anchor, setAnchor] = useState<string | null>(null);
	const [hoursOpen, setHoursOpen] = useState(false);
	const [from, setFrom] = useState("09:00");
	const [to, setTo] = useState("17:00");
	const [error, setError] = useState("");
	const [saving, setSaving] = useState(false);
	const horizonEnd = addDays(today, Math.max(0, form.maxDaysAhead - 1));

	useEffect(() => {
		if (!open) return;
		let active = true;
		void authFetch(eventId ? `/api/booking/blocks?eventId=${encodeURIComponent(eventId)}` : "/api/booking/blocks").then(async (response) => {
			if (!response.ok) throw new Error();
			return response.json() as Promise<{ blocks: SavedBlock[] }>;
		}).then((data) => { if (active) setBlocks(data.blocks); })
			.catch(() => { if (active) setError(t("booking.blocks.loadFailed")); });
		return () => { active = false; };
	}, [open, eventId, t]);

	useEffect(() => {
		if (!open || !eventId) return;
		let active = true;
		void authFetch(`/api/booking/${encodeURIComponent(eventId)}/availability`).then(async (response) => {
			if (!response.ok) throw new Error();
			return response.json() as Promise<{ slots: { localDate: string }[] }>;
		}).then((data) => { if (active) setSlotDates({ eventId, dates: new Set(data.slots.map((slot) => slot.localDate)) }); })
			.catch(() => { /* Keep the schedule view when the preview cannot load. */ });
		return () => { active = false; };
	}, [open, eventId]);

	const overrides = useMemo(() => new Map(form.dateOverrides.map((override) => [override.date, override])), [form.dateOverrides]);

	function statusFor(date: string): DayStatus {
		const dayBlocks = blocks.filter((block) => blockOnDate(block, date));
		if (dayBlocks.some((block) => block.allDay)) return "blocked";
		const override = overrides.get(date);
		const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
		const weeklyOpen = form.availabilityMode === "weekly" && form.weekdays.includes(weekday);
		// Weekly hour blocks (lunch, a standing meeting) are part of the routine, so only one-off hours mark a day.
		if (dayBlocks.some((block) => block.repeat === "none")) return "partial";
		if (override) return override.timeRanges.length ? "override" : "closed";
		if (form.availabilityMode === "explicit") return "closed";
		if (!weeklyOpen) return "closed";
		if (date >= today && date <= horizonEnd && !(slotDates.eventId === eventId && slotDates.dates.has(date))) return "booked";
		return "working";
	}

	function select(date: string, shiftKey: boolean, multi: boolean) {
		setError("");
		setHoursOpen(false);
		if (shiftKey && anchor) {
			const [first, last] = anchor <= date ? [anchor, date] : [date, anchor];
			setSelected(datesBetween(first, last));
			return;
		}
		setAnchor(date);
		if (multi) {
			setSelected((current) => current.includes(date) ? current.filter((item) => item !== date) : [...current, date].sort());
			return;
		}
		setSelected((current) => current.length === 1 && current[0] === date ? [] : [date]);
	}

	function toggleDates(dates: string[]) {
		setError("");
		setHoursOpen(false);
		setAnchor(null);
		setSelected((current) => {
			const all = dates.length > 0 && dates.every((date) => current.includes(date));
			const next = new Set(current);
			for (const date of dates) {
				if (all) next.delete(date);
				else next.add(date);
			}
			return [...next].sort();
		});
	}

	function selectWeekday(month: string, weekday: number) {
		toggleDates(monthDays(month).filter((date) => date && date >= today && new Date(`${date}T00:00:00Z`).getUTCDay() === weekday));
	}

	function selectMonth(month: string) {
		toggleDates(monthDays(month).filter((date) => date && date >= today));
	}

	async function reloadBlocks() {
		const response = await authFetch(eventId ? `/api/booking/blocks?eventId=${encodeURIComponent(eventId)}` : "/api/booking/blocks");
		if (!response.ok) return;
		const data = await response.json() as { blocks: SavedBlock[] };
		setBlocks(data.blocks);
		onBlocksChanged?.();
	}

	async function markNotWorking() {
		if (!selected.length) return;
		setSaving(true);
		setError("");
		const runs = dateRuns(selected);
		try {
			for (const run of runs) {
				const response = await authFetch("/api/booking/blocks", {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ label: t("booking.year.blocked"), timeZone: form.timeZone, startDate: run.start, endDate: run.end === run.start ? null : run.end, allDay: true, startTime: null, endTime: null, repeat: "none", weekdays: [] }),
				});
				if (!response.ok) {
					const data = await response.json() as { error?: string };
					throw new Error(data.error ?? t("booking.year.blockFailed"));
				}
			}
			await reloadBlocks();
			setSelected([]);
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : t("booking.year.blockFailed"));
		} finally { setSaving(false); }
	}

	/**
	 * Frees the selected dates from one-off time off. A block that also covers other dates is trimmed (deleted and
	 * re-created for the dates left over) so clearing one day of a vacation keeps the rest; weekly blocks such as a
	 * lunch break are left alone and managed from "Unavailable times".
	 */
	async function clearBlocks() {
		if (!selected.length) return;
		setSaving(true);
		setError("");
		const picked = new Set(selected);
		try {
			for (const block of blocks.filter((item) => item.userId === currentUserId && item.repeat === "none" && selected.some((date) => blockOnDate(item, date)))) {
				const remaining = datesBetween(block.startDate, block.endDate ?? block.startDate).filter((date) => !picked.has(date));
				const response = await authFetch(`/api/booking/blocks/${encodeURIComponent(block.id)}`, { method: "DELETE" });
				if (!response.ok) throw new Error();
				for (const run of dateRuns(remaining)) {
					const created = await authFetch("/api/booking/blocks", {
						method: "POST",
						headers: { "Content-Type": "application/json" },
						body: JSON.stringify({ label: block.label, timeZone: block.timeZone, startDate: run.start, endDate: run.end, allDay: block.allDay, startTime: block.startTime, endTime: block.endTime, repeat: "none", weekdays: [] }),
					});
					if (!created.ok) throw new Error();
				}
			}
			await reloadBlocks();
			setSelected([]);
		} catch { setError(t("booking.blocks.deleteFailed")); }
		finally { setSaving(false); }
	}

	function applyOverrides(ranges: BookingForm["dateOverrides"][number]["timeRanges"]) {
		const next = new Map(form.dateOverrides.map((override) => [override.date, override]));
		for (const date of selected) next.set(date, { date, timeRanges: ranges });
		onChange({ ...form, dateOverrides: [...next.values()].sort((a, b) => a.date.localeCompare(b.date)) });
		setSelected([]);
		setHoursOpen(false);
	}

	function useWeeklyHours() {
		const next = form.dateOverrides.filter((override) => !selected.includes(override.date));
		onChange({ ...form, dateOverrides: next });
		setSelected([]);
	}

	return <Dialog open={open} onOpenChange={onOpenChange}>
		<DialogContent className="w-full max-w-none max-h-dvh rounded-none p-4 overflow-y-auto sm:w-[min(1120px,calc(100vw-32px))] sm:max-h-[calc(100dvh-2rem)] sm:rounded-2xl sm:p-6" closeClassName="flex min-h-11 min-w-11 items-center justify-center right-2 top-2 lg:min-h-0 lg:min-w-0 lg:right-4 lg:top-4 lg:p-1">
			<DialogHeader>
				<DialogTitle>{t("booking.year.title")}</DialogTitle>
				<DialogDescription>{t("booking.year.description")}</DialogDescription>
			</DialogHeader>
			{error && <Alert tone="danger" role="alert" className="mb-4">{error}</Alert>}
			<div className="mb-4 flex flex-wrap items-center justify-between gap-3">
				<div className="flex items-center gap-2">
					<Button type="button" variant="outline" size="sm" aria-label={t("booking.year.prevYear")} onClick={() => setYear((value) => value - 1)} className="h-11 w-11 p-0 lg:h-8 lg:w-auto lg:px-3"><ChevronLeft className="h-4 w-4" /></Button>
					<span className="min-w-16 text-center text-sm font-semibold text-fg">{year}</span>
					<Button type="button" variant="outline" size="sm" aria-label={t("booking.year.nextYear")} onClick={() => setYear((value) => value + 1)} className="h-11 w-11 p-0 lg:h-8 lg:w-auto lg:px-3"><ChevronRight className="h-4 w-4" /></Button>
				</div>
				<div className="flex flex-wrap gap-x-4 gap-y-1">{LEGEND.map((item) => <span key={item.status} className="inline-flex items-center gap-1.5 text-xs text-fg-muted"><span className={`h-2.5 w-2.5 rounded-full ${DOT_CLASSES[item.status]}`} />{t(item.key)}</span>)}</div>
			</div>
			<div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
				{Array.from({ length: 12 }, (_, index) => `${year}-${String(index + 1).padStart(2, "0")}`).map((month) => <section key={month} className="rounded-xl border border-line p-3">
					<h3 className="mb-2 text-sm font-semibold text-fg"><Button type="button" variant="ghost" size="sm" title={t("booking.year.markNotWorking")} onClick={() => selectMonth(month)} className="h-auto min-h-11 w-full justify-center px-1 py-1 text-sm font-semibold text-fg lg:min-h-0 lg:justify-start lg:py-0">{new Intl.DateTimeFormat(undefined, { month: "long", timeZone: "UTC" }).format(new Date(`${month}-01T12:00:00Z`))}</Button></h3>
					<div className="grid grid-cols-7 gap-1 text-center text-xs text-fg-muted">{WEEKLY_HEADERS.map((weekday) => <Button key={weekday} type="button" variant="ghost" size="sm" aria-label={t("booking.year.selectWeekday", { day: t(`calendar.weekdayShort.${weekday}` as TranslationKey) })} onClick={() => selectWeekday(month, weekday)} className="h-8 w-full min-w-0 justify-center p-0 text-xs text-fg-muted lg:h-5">{narrowWeekday(weekday)}</Button>)}</div>
					<div className="mt-1 grid grid-cols-7 gap-1">{monthDays(month).map((date, dayIndex) => date ? <Button key={date} type="button" variant="ghost" size="sm" disabled={date < today} aria-pressed={selected.includes(date)} aria-label={`${date}, ${t(STATUS_LABELS[statusFor(date)])}`} onClick={(event) => select(date, event.shiftKey, event.ctrlKey || event.metaKey)} className={`h-11 w-full min-w-0 rounded-md p-0 text-xs font-medium sm:h-9 xl:h-8 ${STATUS_CLASSES[statusFor(date)]} ${selected.includes(date) ? "ring-2 ring-focus" : ""} ${date === today ? "underline underline-offset-2" : ""}`}>{Number(date.slice(-2))}</Button> : <span key={`blank-${dayIndex}`} />)}</div>
				</section>)}
			</div>
			{selected.length > 0 && <div className="mt-5 rounded-2xl border border-line p-4">
				<p className="text-sm font-medium text-fg">{t("booking.year.selected", { count: selected.length })}</p>
				{!eventId && <p className="mt-1 text-xs text-fg-muted">{t("booking.year.noEvent")}</p>}
				<div className="mt-3 flex flex-wrap gap-2">
					<Button type="button" variant="outline" size="sm" disabled={saving} onClick={() => void markNotWorking()} className="h-11 lg:h-8">{t("booking.year.markNotWorking")}</Button>
					<Button type="button" variant="outline" size="sm" disabled={saving} onClick={() => void clearBlocks()} className="h-11 lg:h-8">{t("booking.year.clearBlock")}</Button>
					<Button type="button" variant="outline" size="sm" disabled={!eventId} onClick={() => setHoursOpen(true)} className="h-11 lg:h-8">{t("booking.year.setHours")}</Button>
					<Button type="button" variant="outline" size="sm" disabled={!eventId} onClick={() => applyOverrides([])} className="h-11 lg:h-8">{t("booking.year.closeDay")}</Button>
					<Button type="button" variant="ghost" size="sm" disabled={!eventId} onClick={useWeeklyHours} className="h-11 lg:h-8">{t("booking.year.useWeekly")}</Button>
				</div>
				{hoursOpen && <div className="mt-3 grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-end">
					<Field label={t("booking.year.from")} htmlFor="booking-year-from" spacing="sm"><Input id="booking-year-from" type="time" step={900} value={from} onChange={(event) => setFrom(event.target.value)} /></Field>
					<Field label={t("booking.year.to")} htmlFor="booking-year-to" spacing="sm"><Input id="booking-year-to" type="time" step={900} value={to} onChange={(event) => setTo(event.target.value)} /></Field>
					<Button type="button" size="sm" disabled={to <= from} onClick={() => applyOverrides([{ startTime: from, endTime: to }])} className="h-11 lg:h-8">{t("booking.year.apply")}</Button>
					<Button type="button" variant="ghost" size="sm" onClick={() => setHoursOpen(false)} className="h-11 lg:h-8">{t("booking.year.cancel")}</Button>
				</div>}
				<p className="mt-3 text-xs text-fg-muted">{t("booking.year.hint")}</p>
			</div>}
		</DialogContent>
	</Dialog>;
}
