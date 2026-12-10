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

function SectionHeading({ open, label, onClick }: { open: boolean; label: string; onClick: () => void }) {
	return <Button type="button" variant="ghost" onClick={onClick} aria-expanded={open} className={headingClass}>
		<span>{label}</span>
		<ChevronDown className={clsx("h-5 w-5 text-fg-muted transition-transform", open && "rotate-180")} />
	</Button>;
}

/** Buffers, notice, booking window, daily cap and availability mode, saved with the event as `rules`. */
export function BookingRulesSection({ form, activeSection, onToggle, onChange }: SectionProps) {
	const { t } = useLanguage();
	const open = activeSection === "rules";
	const summary = [`${form.minNoticeMinutes} ${t("booking.editor.minutes")}`, `${form.maxDaysAhead} ${t("booking.editor.days")}`, form.maxPerDay ? `${t("booking.editor.maxPerDay")}: ${form.maxPerDay}` : "", form.capacityPerSlot > 1 ? `${t("booking.editor.capacityPerSlot")}: ${form.capacityPerSlot}` : "", form.availabilityMode === "explicit" ? t("booking.editor.modeExplicit") : ""].filter(Boolean).join(" · ");
	return <section className={sectionClass}>
		<SectionHeading open={open} label={t("booking.editor.rules")} onClick={() => onToggle("rules")} />
		{open ? <div className="mt-4 space-y-4">
			<p className="text-xs text-fg-muted">{t("booking.editor.rulesHint")}</p>
			<Field label={t("booking.editor.availabilityMode")} htmlFor="booking-rule-mode" hint={t("booking.editor.modeHint")}>
				<Select id="booking-rule-mode" value={form.availabilityMode} onChange={(event) => onChange({ ...form, availabilityMode: event.target.value === "explicit" ? "explicit" : "weekly" })}>
					<option value="weekly">{t("booking.editor.modeWeekly")}</option>
					<option value="explicit">{t("booking.editor.modeExplicit")}</option>
				</Select>
			</Field>
			<div className="grid grid-cols-2 gap-3">
				<Field label={t("booking.editor.bufferBefore")} htmlFor="booking-rule-buffer-before" hint={t("booking.editor.minutes")}><Select id="booking-rule-buffer-before" className="h-10 w-full" value={form.bufferBeforeMinutes} onChange={(event) => onChange({ ...form, bufferBeforeMinutes: Number(event.target.value) })}>{BOOKING_MINUTE_OPTIONS.map((minutes) => <option key={minutes} value={minutes}>{`${minutes} ${t("booking.editor.minutes")}`}</option>)}{!BOOKING_MINUTE_OPTIONS.includes(form.bufferBeforeMinutes) && <option value={form.bufferBeforeMinutes}>{`${form.bufferBeforeMinutes} ${t("booking.editor.minutes")}`}</option>}</Select></Field>
				<Field label={t("booking.editor.bufferAfter")} htmlFor="booking-rule-buffer-after" hint={t("booking.editor.minutes")}><Select id="booking-rule-buffer-after" className="h-10 w-full" value={form.bufferAfterMinutes} onChange={(event) => onChange({ ...form, bufferAfterMinutes: Number(event.target.value) })}>{BOOKING_MINUTE_OPTIONS.map((minutes) => <option key={minutes} value={minutes}>{`${minutes} ${t("booking.editor.minutes")}`}</option>)}{!BOOKING_MINUTE_OPTIONS.includes(form.bufferAfterMinutes) && <option value={form.bufferAfterMinutes}>{`${form.bufferAfterMinutes} ${t("booking.editor.minutes")}`}</option>}</Select></Field>
			</div>
			<p className="-mt-2 text-xs text-fg-muted">{t("booking.editor.bufferHint")}</p>
			<div className="grid grid-cols-2 gap-3">
				<Field label={t("booking.editor.minNotice")} htmlFor="booking-rule-notice" hint={t("booking.editor.minutes")}><Select id="booking-rule-notice" className="h-10 w-full" value={form.minNoticeMinutes} onChange={(event) => onChange({ ...form, minNoticeMinutes: Number(event.target.value) })}>{BOOKING_MINUTE_OPTIONS.map((minutes) => <option key={minutes} value={minutes}>{`${minutes} ${t("booking.editor.minutes")}`}</option>)}{!BOOKING_MINUTE_OPTIONS.includes(form.minNoticeMinutes) && <option value={form.minNoticeMinutes}>{`${form.minNoticeMinutes} ${t("booking.editor.minutes")}`}</option>}</Select></Field>
				<Field label={t("booking.editor.maxDaysAhead")} htmlFor="booking-rule-ahead" hint={t("booking.editor.days")}><Input id="booking-rule-ahead" type="number" min={1} max={365} value={form.maxDaysAhead} onChange={(event) => onChange({ ...form, maxDaysAhead: Number(event.target.value) })} /></Field>
			</div>
			<Field label={t("booking.editor.maxPerDay")} htmlFor="booking-rule-per-day" hint={t("booking.editor.maxPerDayHint")}><Input id="booking-rule-per-day" type="number" min={1} max={100} value={form.maxPerDay ?? ""} placeholder={t("booking.editor.unlimited")} onChange={(event) => onChange({ ...form, maxPerDay: event.target.value === "" ? null : Number(event.target.value) })} /></Field>
			<Field label={t("booking.editor.capacityPerSlot")} htmlFor="booking-rule-capacity" hint={t("booking.editor.capacityPerSlotHint")}><Input id="booking-rule-capacity" type="number" min={1} max={100} value={form.capacityPerSlot} onChange={(event) => onChange({ ...form, capacityPerSlot: Number(event.target.value) })} /></Field>
		</div> : <Button type="button" variant="ghost" onClick={() => onToggle("rules")} className={summaryClass}><Clock3 className="h-4 w-4 shrink-0" />{summary}</Button>}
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
		{open ? <div className="mt-4 space-y-4">
			<p className="text-xs text-fg-muted">{t("booking.editor.overridesHint")}</p>
			{form.dateOverrides.length === 0
				? <p className="rounded-xl bg-surface-subtle px-3 py-2 text-sm text-fg-muted">{t("booking.editor.overridesNone")}</p>
				: <div className="space-y-2">{form.dateOverrides.map((override) => <div key={override.date} className="flex items-center gap-2 rounded-xl bg-surface-subtle px-3 py-2">
					<span className="min-w-0 flex-1 text-sm">
						<span className="block font-medium text-fg">{override.date}</span>
						<span className="block text-xs text-fg-muted">{override.timeRanges.length ? override.timeRanges.map((range) => `${range.startTime}–${range.endTime}`).join(", ") : t("booking.editor.overrideClosed")}</span>
					</span>
					<IconButton aria-label={t("booking.editor.removeOverride", { date: override.date })} onClick={() => onChange({ ...form, dateOverrides: form.dateOverrides.filter((item) => item.date !== override.date) })}><Trash2 className="h-4 w-4" /></IconButton>
				</div>)}</div>}
			<div className="grid grid-cols-3 gap-2">
				<Field label={t("booking.editor.overrideDate")} htmlFor="booking-override-date" spacing="sm"><Input id="booking-override-date" type="date" value={date} onChange={(event) => { setDate(event.target.value); setError(""); }} /></Field>
				<Field label={t("booking.editor.overrideFrom")} htmlFor="booking-override-from" spacing="sm"><Input id="booking-override-from" type="time" step={900} value={from} onChange={(event) => setFrom(event.target.value)} /></Field>
				<Field label={t("booking.editor.overrideTo")} htmlFor="booking-override-to" spacing="sm"><Input id="booking-override-to" type="time" step={900} value={to} onChange={(event) => setTo(event.target.value)} /></Field>
			</div>
			{error && <Alert tone="danger" role="alert">{error}</Alert>}
			<div className="flex flex-wrap gap-2">
				<Button type="button" variant="outline" size="sm" onClick={() => add(false)}>{t("booking.editor.addOverride")}</Button>
				<Button type="button" variant="ghost" size="sm" onClick={() => add(true)}>{t("booking.editor.overrideClosed")}</Button>
				<Button type="button" variant="ghost" size="sm" onClick={onOpenCalendar}><CalendarDays className="h-4 w-4" />{t("booking.year.open")}</Button>
			</div>
		</div> : <Button type="button" variant="ghost" onClick={() => onToggle("overrides")} className={summaryClass}><CalendarDays className="h-4 w-4 shrink-0" />{form.dateOverrides.length ? `${t("booking.editor.overrides")}: ${form.dateOverrides.length}` : t("booking.editor.overridesNone")}</Button>}
	</section>;
}
