"use client";

import { useState } from "react";
import clsx from "clsx";
import { CalendarDays, ChevronDown, Clock3, Trash2 } from "@/components/icons";
import { useLanguage } from "@/components/language-provider";
import { Alert, Button, Field, IconButton, Input, Select } from "@/design-system";
import { isValidBookingDate } from "@/lib/booking/blocks-utils";
import { BOOKING_MINUTE_OPTIONS } from "@/lib/booking/minutes";
import type { BookingEditorSection, BookingForm } from "./types";

type SectionProps = {
	form: BookingForm;
	activeSection: BookingEditorSection | null;
	onToggle: (section: BookingEditorSection) => void;
	onChange: (form: BookingForm) => void;
};

const sectionClass = "border-b border-line px-5 py-5";
const headingClass = "h-auto w-full justify-between gap-3 rounded-none px-0 py-0 text-left text-base font-semibold text-fg hover:bg-transparent";
const summaryClass = "mt-2 h-auto w-full justify-start gap-2 rounded-none px-0 py-0 text-left text-sm font-normal text-fg-muted hover:bg-transparent";
const chevronClass = "h-5 w-5 shrink-0 text-fg-muted transition-transform";
const DAY_OPTIONS = [1, 2, 3, 5, 7, 10, 14, 21, 30, 60, 90, 180, 365];

function withCurrentValue(options: number[], value: number): number[] {
	return options.includes(value) ? options : [...options, value].sort((a, b) => a - b);
}

function SectionHeading({ open, label, onClick }: { open: boolean; label: string; onClick: () => void }) {
	return <Button type="button" variant="ghost" onClick={onClick} aria-expanded={open} className={headingClass}>
		<span>{label}</span>
		<ChevronDown className={clsx(chevronClass, open && "rotate-180")} aria-hidden="true" />
	</Button>;
}

/** Buffers, notice, booking window, daily cap and availability mode, saved with the event as `rules`. */
export function BookingRulesSection({ form, activeSection, onToggle, onChange }: SectionProps) {
	const { t } = useLanguage();
	const open = activeSection === "rules";
	const summary = [`${form.minNoticeMinutes} ${t("booking.editor.minutes")}`, `${form.maxDaysAhead} ${t("booking.editor.days")}`, form.maxPerDay ? `${t("booking.editor.maxPerDay")}: ${form.maxPerDay}` : "", form.capacityPerSlot > 1 ? `${t("booking.editor.capacityPerSlot")}: ${form.capacityPerSlot}` : "", form.availabilityMode === "explicit" ? t("booking.editor.modeExplicit") : ""].filter(Boolean).join(" · ");
	const minutesLabel = t("booking.editor.minutes");
	const daysLabel = t("booking.editor.days");
	return <section className={sectionClass}>
		<SectionHeading open={open} label={t("booking.editor.rules")} onClick={() => onToggle("rules")} />
		{open ? <div className="mt-4 space-y-3">
			<p className="text-xs text-fg-muted">{t("booking.editor.rulesHint")}</p>
			<Field label={t("booking.editor.availabilityMode")} htmlFor="booking-rule-mode" hint={t("booking.editor.modeHint")}>
				<Select id="booking-rule-mode" containerClassName="w-full" value={form.availabilityMode} onChange={(event) => onChange({ ...form, availabilityMode: event.target.value === "explicit" ? "explicit" : "weekly" })}>
					<option value="weekly">{t("booking.editor.modeWeekly")}</option>
					<option value="explicit">{t("booking.editor.modeExplicit")}</option>
				</Select>
			</Field>
			<div className="grid gap-3 sm:grid-cols-2">
				<Field label={`${t("booking.editor.bufferBefore")} (${minutesLabel})`} htmlFor="booking-rule-buffer-before">
					<Select id="booking-rule-buffer-before" containerClassName="w-full" value={form.bufferBeforeMinutes} onChange={(event) => onChange({ ...form, bufferBeforeMinutes: Number(event.target.value) })}>
						{withCurrentValue(BOOKING_MINUTE_OPTIONS, form.bufferBeforeMinutes).map((minutes) => <option key={minutes} value={minutes}>{`${minutes} ${minutesLabel}`}</option>)}
					</Select>
				</Field>
				<Field label={`${t("booking.editor.bufferAfter")} (${minutesLabel})`} htmlFor="booking-rule-buffer-after">
					<Select id="booking-rule-buffer-after" containerClassName="w-full" value={form.bufferAfterMinutes} onChange={(event) => onChange({ ...form, bufferAfterMinutes: Number(event.target.value) })}>
						{withCurrentValue(BOOKING_MINUTE_OPTIONS, form.bufferAfterMinutes).map((minutes) => <option key={minutes} value={minutes}>{`${minutes} ${minutesLabel}`}</option>)}
					</Select>
				</Field>
			</div>
			<p className="text-xs text-fg-muted">{t("booking.editor.bufferHint")}</p>
			<div className="grid gap-3 sm:grid-cols-2">
				<Field label={`${t("booking.editor.minNotice")} (${minutesLabel})`} htmlFor="booking-rule-notice">
					<Select id="booking-rule-notice" containerClassName="w-full" value={form.minNoticeMinutes} onChange={(event) => onChange({ ...form, minNoticeMinutes: Number(event.target.value) })}>
						{withCurrentValue(BOOKING_MINUTE_OPTIONS, form.minNoticeMinutes).map((minutes) => <option key={minutes} value={minutes}>{`${minutes} ${minutesLabel}`}</option>)}
					</Select>
				</Field>
				<Field label={`${t("booking.editor.maxDaysAhead")} (${daysLabel})`} htmlFor="booking-rule-ahead">
					<Select id="booking-rule-ahead" containerClassName="w-full" value={form.maxDaysAhead} onChange={(event) => onChange({ ...form, maxDaysAhead: Number(event.target.value) })}>
						{withCurrentValue(DAY_OPTIONS, form.maxDaysAhead).map((days) => <option key={days} value={days}>{`${days} ${daysLabel}`}</option>)}
					</Select>
				</Field>
			</div>
			<div className="grid gap-3 sm:grid-cols-2">
				<Field label={t("booking.editor.maxPerDay")} htmlFor="booking-rule-per-day" hint={t("booking.editor.maxPerDayHint")}>
					<Input id="booking-rule-per-day" type="number" min={1} max={100} value={form.maxPerDay ?? ""} placeholder={t("booking.editor.unlimited")} onChange={(event) => onChange({ ...form, maxPerDay: event.target.value === "" ? null : Number(event.target.value) })} />
				</Field>
				<Field label={t("booking.editor.capacityPerSlot")} htmlFor="booking-rule-capacity" hint={t("booking.editor.capacityPerSlotHint")}>
					<Input id="booking-rule-capacity" type="number" min={1} max={100} value={form.capacityPerSlot} onChange={(event) => onChange({ ...form, capacityPerSlot: Number(event.target.value) })} />
				</Field>
			</div>
		</div> : <Button type="button" variant="ghost" onClick={() => onToggle("rules")} className={summaryClass}>
			<Clock3 className="h-4 w-4 shrink-0" aria-hidden="true" /><span className="truncate">{summary}</span>
		</Button>}
	</section>;
}

/** Per-date hours that replace the weekly schedule, or close the date. Saved with the event as `dateOverrides`. */
export function BookingDateOverridesSection({ form, activeSection, onToggle, onChange, onOpenCalendar }: SectionProps & { onOpenCalendar: () => void }) {
	const { t } = useLanguage();
	const open = activeSection === "overrides";
	const [date, setDate] = useState("");
	const [from, setFrom] = useState("09:00");
	const [to, setTo] = useState("17:00");
	const [error, setError] = useState("");

	function add(closed: boolean) {
		setError("");
		if (!isValidBookingDate(date)) { setError(t("booking.editor.overrideDate")); return; }
		if (form.dateOverrides.some((override) => override.date === date)) { setError(t("booking.editor.overrideExists")); return; }
		if (!closed && to <= from) { setError(t("booking.editor.overrideTimeRequired")); return; }
		onChange({ ...form, dateOverrides: [...form.dateOverrides, { date, timeRanges: closed ? [] : [{ startTime: from, endTime: to }] }].sort((a, b) => a.date.localeCompare(b.date)) });
		setDate("");
	}

	return <section className={sectionClass}>
		<SectionHeading open={open} label={t("booking.editor.overrides")} onClick={() => onToggle("overrides")} />
		{open ? <div className="mt-4 space-y-3">
			<p className="text-xs text-fg-muted">{t("booking.editor.overridesHint")}</p>
			{form.dateOverrides.length === 0
				? <p className="rounded-xl bg-surface-subtle px-3 py-2 text-sm text-fg-muted">{t("booking.editor.overridesNone")}</p>
				: <div className="space-y-2">{form.dateOverrides.map((override) => <div key={override.date} className="flex items-center gap-2 rounded-xl bg-surface-subtle px-3 py-2">
					<span className="min-w-0 flex-1 text-sm">
						<span className="block font-medium text-fg">{override.date}</span>
						<span className="block text-xs text-fg-muted">{override.timeRanges.length ? override.timeRanges.map((range) => `${range.startTime}–${range.endTime}`).join(", ") : t("booking.editor.overrideClosed")}</span>
					</span>
					<IconButton aria-label={t("booking.editor.removeOverride", { date: override.date })} onClick={() => onChange({ ...form, dateOverrides: form.dateOverrides.filter((item) => item.date !== override.date) })}><Trash2 className="h-4 w-4" aria-hidden="true" /></IconButton>
				</div>)}</div>}
			<div className="grid gap-3 sm:grid-cols-2">
				<Field label={t("booking.editor.overrideDate")} htmlFor="booking-override-date" spacing="sm" className="sm:col-span-2"><Input id="booking-override-date" type="date" value={date} onChange={(event) => { setDate(event.target.value); setError(""); }} /></Field>
				<Field label={t("booking.editor.overrideFrom")} htmlFor="booking-override-from" spacing="sm"><Input id="booking-override-from" type="time" step={900} value={from} onChange={(event) => setFrom(event.target.value)} /></Field>
				<Field label={t("booking.editor.overrideTo")} htmlFor="booking-override-to" spacing="sm"><Input id="booking-override-to" type="time" step={900} value={to} onChange={(event) => setTo(event.target.value)} /></Field>
			</div>
			{error && <Alert tone="danger" role="alert">{error}</Alert>}
			<div className="flex flex-wrap gap-2">
				<Button type="button" variant="outline" size="sm" onClick={() => add(false)}>{t("booking.editor.addOverride")}</Button>
				<Button type="button" variant="ghost" size="sm" onClick={() => add(true)}>{t("booking.editor.overrideClosed")}</Button>
				<Button type="button" variant="ghost" size="sm" onClick={onOpenCalendar}><CalendarDays className="h-4 w-4" aria-hidden="true" />{t("booking.year.open")}</Button>
			</div>
		</div> : <Button type="button" variant="ghost" onClick={() => onToggle("overrides")} className={summaryClass}>
			<CalendarDays className="h-4 w-4 shrink-0" aria-hidden="true" /><span className="truncate">{form.dateOverrides.length ? `${t("booking.editor.overrides")}: ${form.dateOverrides.length}` : t("booking.editor.overridesNone")}</span>
		</Button>}
	</section>;
}
