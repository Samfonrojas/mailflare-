"use client";

import { useEffect, useState } from "react";
import { Ban, Trash2 } from "@/components/icons";
import { useLanguage } from "@/components/language-provider";
import { Alert, Button, confirmDestructive, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, Field, IconButton, Input, Select, Switch } from "@/design-system";
import { authFetch } from "@/lib/auth/client";
import { zonedDateFields } from "@/lib/time/utils";
import type { TranslationKey } from "@/lib/i18n/types";
import type { BookingBlock } from "@/lib/booking/types";

type SavedBlock = BookingBlock & { id: string; userId: string; label: string };

type UnavailableTimesDialogProps = {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onChanged?: () => void;
};

const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6] as const;

function todayIn(timeZone: string): string {
	return zonedDateFields(new Date(), timeZone).toISOString().slice(0, 10);
}

export function UnavailableTimesDialog({ open, onOpenChange, onChanged }: UnavailableTimesDialogProps) {
	const { t } = useLanguage();
	const [blocks, setBlocks] = useState<SavedBlock[]>([]);
	const [loading, setLoading] = useState(false);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState("");
	const [timeZone] = useState(() => (typeof Intl === "undefined" ? "UTC" : Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"));
	const [label, setLabel] = useState("");
	const [startDate, setStartDate] = useState(() => todayIn(typeof Intl === "undefined" ? "UTC" : Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"));
	const [endDate, setEndDate] = useState("");
	const [allDay, setAllDay] = useState(true);
	const [startTime, setStartTime] = useState("12:00");
	const [endTime, setEndTime] = useState("13:00");
	const [repeat, setRepeat] = useState<BookingBlock["repeat"]>("none");
	const [weekdays, setWeekdays] = useState<number[]>([]);
	const [nth, setNth] = useState(1);

	useEffect(() => {
		if (!open) return;
		let active = true;
		void authFetch("/api/booking/blocks").then(async (response) => {
			if (!response.ok) throw new Error();
			return response.json() as Promise<{ blocks: SavedBlock[] }>;
		}).then((data) => { if (active) setBlocks(data.blocks); })
			.catch(() => { if (active) setError(t("booking.blocks.loadFailed")); })
			.finally(() => { if (active) setLoading(false); });
		return () => { active = false; };
	}, [open, t]);

	function resetForm() {
		setLabel("");
		setEndDate("");
		setAllDay(true);
		setStartTime("12:00");
		setEndTime("13:00");
		setRepeat("none");
		setWeekdays([]);
		setNth(1);
		setStartDate(todayIn(timeZone));
	}

	function handleOpenChange(value: boolean) {
		if (value) { setError(""); setLoading(true); }
		onOpenChange(value);
	}

	async function reload() {
		const response = await authFetch("/api/booking/blocks");
		if (!response.ok) return;
		const data = await response.json() as { blocks: SavedBlock[] };
		setBlocks(data.blocks);
		onChanged?.();
	}

	async function save() {
		setSaving(true);
		setError("");
		try {
			const response = await authFetch("/api/booking/blocks", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					label,
					timeZone,
					startDate,
					endDate: endDate || null,
					allDay,
					startTime: allDay ? null : startTime,
					endTime: allDay ? null : endTime,
					repeat,
					weekdays: repeat === "none" ? [] : weekdays,
					nth: repeat === "monthly-nth" ? nth : undefined,
				}),
			});
			const data = await response.json() as { error?: string };
			if (!response.ok) { setError(data.error ?? t("booking.blocks.saveFailed")); return; }
			await reload();
			resetForm();
		} catch { setError(t("booking.blocks.saveFailed")); }
		finally { setSaving(false); }
	}

	async function remove(block: SavedBlock) {
		if (!await confirmDestructive(t("booking.blocks.deleteConfirm"))) return;
		try {
			const response = await authFetch(`/api/booking/blocks/${encodeURIComponent(block.id)}`, { method: "DELETE" });
			if (!response.ok) throw new Error();
			await reload();
		} catch { setError(t("booking.blocks.deleteFailed")); }
	}

	const canSave = !!startDate && (allDay || (!!startTime && !!endTime && endTime > startTime)) && (repeat === "none" || weekdays.length > 0) && (repeat !== "monthly-nth" || weekdays.length === 1);

	return <Dialog open={open} onOpenChange={handleOpenChange}>
		<DialogContent className="w-full max-w-none max-h-dvh rounded-none p-4 overflow-y-auto sm:w-[min(640px,calc(100vw-32px))] sm:max-h-[calc(100dvh-2rem)] sm:rounded-2xl sm:p-6" closeClassName="flex min-h-11 min-w-11 items-center justify-center right-2 top-2 lg:min-h-0 lg:min-w-0 lg:right-4 lg:top-4 lg:p-1">
			<DialogHeader>
				<DialogTitle>{t("booking.blocks.title")}</DialogTitle>
				<DialogDescription>{t("booking.blocks.description")}</DialogDescription>
			</DialogHeader>
			{error && <Alert tone="danger" role="alert" className="mb-4">{error}</Alert>}
			<div className="space-y-2">
				{loading ? <p className="text-sm text-fg-muted">{t("booking.loadingEllipsis")}</p> : blocks.length === 0 ? <p className="rounded-lg bg-surface-subtle px-3 py-4 text-sm text-fg-muted">{t("booking.blocks.none")}</p> : blocks.map((block) => <div key={block.id} className="flex items-center gap-3 rounded-lg border border-line px-3 py-2">
					<Ban className="h-4 w-4 shrink-0 text-fg-muted" />
					<div className="min-w-0 flex-1">
						<p className="truncate text-sm font-medium text-fg">{block.label || (block.allDay ? t("booking.blocks.allDay") : `${block.startTime}–${block.endTime}`)}</p>
						<p className="break-words text-xs text-fg-muted">
							{block.startDate}{block.endDate && block.endDate !== block.startDate ? ` – ${block.endDate}` : ""}{!block.allDay && block.startTime && block.endTime ? ` · ${block.startTime}–${block.endTime}` : ""}{block.repeat === "monthly-nth" ? ` · ${t("booking.blocks.nth")} ${block.nth === -1 ? t("booking.blocks.last") : block.nth} · ${t(`calendar.weekdayShort.${block.weekdays[0]}` as TranslationKey)}` : block.repeat === "weekly" ? ` · ${block.weekdays.map((day) => t(`calendar.weekdayShort.${day}` as TranslationKey)).join(", ")}` : ""}{!block.endDate ? ` · ${t("booking.blocks.forever")}` : ""} · {block.timeZone}
						</p>
					</div>
					<IconButton aria-label={t("booking.blocks.delete")} onClick={() => void remove(block)} className="inline-flex h-11 w-11 shrink-0 items-center justify-center lg:h-8 lg:w-8"><Trash2 className="h-4 w-4" /></IconButton>
				</div>)}
			</div>
			<div className="mt-5 space-y-4 rounded-2xl border border-line p-3 sm:p-4">
				<Field label={t("booking.blocks.label")} htmlFor="booking-block-label"><Input id="booking-block-label" value={label} onChange={(event) => setLabel(event.target.value)} placeholder={t("booking.blocks.labelPlaceholder")} maxLength={120} /></Field>
				<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
					<Field label={t("booking.blocks.startDate")} htmlFor="booking-block-start"><Input id="booking-block-start" type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} /></Field>
					<Field label={t("booking.blocks.endDate")} htmlFor="booking-block-end"><Input id="booking-block-end" type="date" value={endDate} min={startDate} onChange={(event) => setEndDate(event.target.value)} /></Field>
				</div>
				<div className="flex min-h-11 items-center justify-between gap-3 rounded-lg bg-surface-subtle px-3 py-2">
					<span className="text-sm font-medium text-fg-body">{t("booking.blocks.allDay")}</span>
					<Switch checked={allDay} onCheckedChange={setAllDay} aria-label={t("booking.blocks.allDay")} />
				</div>
				{!allDay && <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
					<Field label={t("booking.blocks.from")} htmlFor="booking-block-from"><Input id="booking-block-from" type="time" step={900} value={startTime} onChange={(event) => setStartTime(event.target.value)} /></Field>
					<Field label={t("booking.blocks.to")} htmlFor="booking-block-to"><Input id="booking-block-to" type="time" step={900} value={endTime} onChange={(event) => setEndTime(event.target.value)} /></Field>
				</div>}
				<Field label={t("booking.blocks.repeat")} htmlFor="booking-block-repeat"><Select id="booking-block-repeat" value={repeat} onChange={(event) => { const value = event.target.value; setRepeat(value === "weekly" || value === "monthly-nth" ? value : "none"); if (value === "monthly-nth" && weekdays.length > 1) setWeekdays([weekdays[0]]); }}><option value="none">{t("booking.blocks.repeatNone")}</option><option value="weekly">{t("booking.blocks.repeatWeekly")}</option><option value="monthly-nth">{t("booking.blocks.repeatMonthlyNth")}</option></Select></Field>
				{repeat === "monthly-nth" && <Field label={t("booking.blocks.nth")} htmlFor="booking-block-nth"><Select id="booking-block-nth" value={nth} onChange={(event) => setNth(Number(event.target.value))}>{[1, 2, 3, 4, 5].map((value) => <option key={value} value={value}>{value}</option>)}<option value={-1}>{t("booking.blocks.last")}</option></Select></Field>}
				{repeat !== "none" && <div>
					<p className="text-sm font-medium text-fg-body">{t("booking.blocks.weekdays")}</p>
					<div className="mt-2 flex flex-wrap gap-1.5">{WEEKDAYS.map((day) => <Button key={day} type="button" size="sm" variant={weekdays.includes(day) ? "default" : "outline"} aria-pressed={weekdays.includes(day)} onClick={() => setWeekdays((current) => repeat === "monthly-nth" ? current.includes(day) ? [] : [day] : current.includes(day) ? current.filter((value) => value !== day) : [...current, day].sort())} className="h-11 min-w-11 lg:h-8 lg:min-w-0">{t(`calendar.weekdayShort.${day}` as TranslationKey)}</Button>)}</div>
					<p className="mt-1 text-xs text-fg-muted">{t("booking.blocks.forever")}</p>
				</div>}
				<Button type="button" disabled={!canSave || saving} onClick={() => void save()} className="min-h-11 w-full sm:w-auto lg:min-h-10">{saving ? t("booking.blocks.saving") : t("booking.blocks.save")}</Button>
			</div>
		</DialogContent>
	</Dialog>;
}
