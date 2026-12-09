"use client";

import { useRef, useState } from "react";
import { CalendarDays, ChevronDown, Clock3, Mail, MapPin, MoreHorizontal, Plus, Trash2, UserRound } from "@/components/icons";
import { BOOKING_TEMPLATE_PLACEHOLDERS, CONFIRMATION_BODY_MAX, CONFIRMATION_SUBJECT_MAX, DEFAULT_CONFIRMATION_BODY, DEFAULT_CONFIRMATION_SUBJECT } from "@/lib/booking/confirmation-utils";
import clsx from "clsx";
import { useLanguage } from "@/components/language-provider";
import { folderColorKeys } from "@/lib/folders/color-keys";
import type { TranslationKey } from "@/lib/i18n/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FOLDER_COLOR_OPTIONS } from "@/lib/folders/colors";
import { slugifyBookingName } from "@/lib/booking/utils";
import type { BookingEditorProps } from "./editor-types";
import type { BookingEditorSection } from "./types";
import { bookingFormWithName, durationLabel, formAvailabilityLabel, matchBookingHost, nextBookingTimeRange, WEEKDAYS } from "./utils";
import { BookingHostAvatar } from "./booking-host-avatar";
import { AvailabilityYearDialog } from "./availability-year";
import { BookingDateOverridesSection, BookingRulesSection } from "./booking-rules-sections";
import { Select } from "@/components/ui/select";
import { Button as DsButton, IconButton, Input as DsInput, Switch } from "@/design-system";
import type { BookingTimeRange } from "@/lib/booking/types";

function TimeRangesEditor({ ranges, durationMinutes, onChange }: { ranges: BookingTimeRange[]; durationMinutes: number; onChange: (ranges: BookingTimeRange[]) => void }) {
	const { t } = useLanguage();
	return <div className="w-full min-w-0 space-y-2">
		{ranges.map((range, index) => <div key={index} className="grid w-full grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-end gap-2">
			<DsInput type="time" step={900} aria-label={`${t("calendar.from")} ${index + 1}`} value={range.startTime} onChange={(event) => onChange(ranges.map((item, itemIndex) => itemIndex === index ? { ...item, startTime: event.target.value } : item))} className="min-w-0" />
			<DsInput type="time" step={900} aria-label={`${t("calendar.to")} ${index + 1}`} value={range.endTime} onChange={(event) => onChange(ranges.map((item, itemIndex) => itemIndex === index ? { ...item, endTime: event.target.value } : item))} className="min-w-0" />
			<IconButton aria-label={t("booking.editor.removeTime", { n: index + 1 })} disabled={ranges.length === 1} onClick={() => onChange(ranges.filter((_, itemIndex) => itemIndex !== index))} className="h-11 w-11 shrink-0 lg:h-10 lg:w-10"><Trash2 className="h-4 w-4" /></IconButton>
		</div>)}
		<DsButton type="button" variant="ghost" size="sm" disabled={ranges.length >= 12} onClick={() => onChange([...ranges, nextBookingTimeRange(ranges, durationMinutes)])} className="min-h-11 justify-start px-0 lg:min-h-0"><Plus className="h-4 w-4" />{t("booking.editor.addTime")}</DsButton>
	</div>;
}

export function BookingEditor({ form, open, editingId, username, hosts, canManageHosts, currentUserId, saving, onChange, onClose, onSave, onDelete, onToggleEnabled, onClosed }: BookingEditorProps) {
	const { t } = useLanguage();
	const [activeSection, setActiveSection] = useState<BookingEditorSection>(null);
	const [nameEditing, setNameEditing] = useState(false);
	const [moreOpen, setMoreOpen] = useState(false);
	const [hostQuery, setHostQuery] = useState("");
	const [hostError, setHostError] = useState("");
	const [calendarOpen, setCalendarOpen] = useState(false);
	const [differentHours, setDifferentHours] = useState(() => Object.keys(form.weekdayRanges).length > 0);
	// Opening the editor, or switching it to another booking, starts from a collapsed, clean panel.
	const [shownFor, setShownFor] = useState({ editingId, open });
	if (shownFor.editingId !== editingId || shownFor.open !== open) {
		setShownFor({ editingId, open });
		if (open) { setActiveSection(null); setNameEditing(false); setMoreOpen(false); setHostQuery(""); setHostError(""); setDifferentHours(Object.keys(form.weekdayRanges).length > 0); }
	}
	const sectionClass = "border-b border-neutral-200 px-5 py-5";
	const headingClass = "flex min-h-11 w-full items-center justify-between gap-3 py-1 text-left text-base font-semibold text-neutral-900 lg:min-h-0 lg:py-0";
	const fieldClass = "h-10 w-full rounded-xl border border-neutral-200 bg-white px-3 text-sm";
	const toggle = (section: BookingEditorSection) => setActiveSection((current) => current === section ? null : section);
	const confirmationBodyRef = useRef<HTMLTextAreaElement>(null);
	// Placeholder chips go where the cursor is in the message, or at its end.
	function insertPlaceholder(name: string) {
		const field = confirmationBodyRef.current;
		const token = `{${name}}`;
		const start = field?.selectionStart ?? form.confirmationBody.length;
		const end = field?.selectionEnd ?? start;
		onChange({ ...form, confirmationBody: form.confirmationBody.slice(0, start) + token + form.confirmationBody.slice(end) });
		requestAnimationFrame(() => { field?.focus(); field?.setSelectionRange(start + token.length, start + token.length); });
	}

	return <aside aria-label={t("booking.editor.details")} aria-hidden={!open} inert={!open} onTransitionEnd={(event) => { if (event.target === event.currentTarget && event.propertyName === "width" && !open) onClosed(); }} className={clsx("relative z-10 h-full shrink-0 overflow-hidden transition-[width] duration-300 ease-in-out motion-reduce:transition-none", open ? "w-full lg:w-[392px]" : "w-0")}>
		<div className={clsx("flex h-full w-full flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl shadow-neutral-100 transition-transform duration-300 ease-in-out motion-reduce:transition-none lg:w-[392px]", open ? "translate-x-0" : "translate-x-full")}>
			<div className="min-h-0 flex-1 overflow-y-auto overscroll-contain scrollbar-gutter-stable">
				<section className={sectionClass}>
					<div className="flex items-center gap-3">
						<button type="button" onClick={() => setActiveSection("event")} aria-label={t("booking.editor.editColor")} className="relative h-6 w-6 shrink-0 rounded-full before:absolute before:-inset-2.5 lg:before:hidden" style={{ backgroundColor: form.color }} />
						{nameEditing ? <Input autoFocus aria-label={t("booking.editor.meetingName")} value={form.name} onChange={(event) => onChange(bookingFormWithName(form, event.target.value))} onBlur={() => setNameEditing(false)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === "Escape") setNameEditing(false); }} placeholder={t("booking.editor.newMeeting")} maxLength={120} className="min-w-0 flex-1 cursor-text bg-neutral-100 text-xl font-semibold" /> : <button type="button" onClick={() => { setActiveSection("event"); setNameEditing(true); }} className={clsx("min-w-0 flex-1 break-words text-left text-xl font-semibold text-neutral-900", activeSection === "event" ? "cursor-text rounded-lg bg-neutral-100 px-2 py-1" : "hover:text-blue-700")}>{form.name || t("booking.editor.newMeeting")}</button>}
						<button type="button" onClick={() => toggle("event")} aria-label={t("booking.editor.toggleDetails")} aria-expanded={activeSection === "event"} className="flex min-h-11 min-w-11 items-center justify-center rounded-full p-1 text-neutral-500 hover:bg-neutral-100 lg:min-h-0 lg:min-w-0 lg:p-1"><ChevronDown className={clsx("h-5 w-5 transition-transform", activeSection === "event" && "rotate-180")} /></button>
					</div>
					{activeSection === "event" && <div className="mt-5 space-y-4"><label className="block text-sm font-medium text-neutral-700">{t("booking.editor.slug")}<Input value={form.slug} onChange={(event) => onChange({ ...form, slug: slugifyBookingName(event.target.value) })} placeholder={t("booking.editor.slugPlaceholder")} maxLength={80} className="mt-2" /><span className="mt-1 block break-all text-xs font-normal text-neutral-500">/c/{username || t("booking.editor.yourName")}/{form.slug || t("booking.editor.eventSlug")}</span></label><label className="block text-sm font-medium text-neutral-700">{t("calendar.description")}<Textarea value={form.description} onChange={(event) => onChange({ ...form, description: event.target.value })} placeholder={t("booking.editor.descriptionPlaceholder")} maxLength={2000} rows={4} className="mt-2 resize-y" /></label><fieldset><legend className="text-sm font-medium text-neutral-700">{t("booking.editor.color")}</legend><div className="mt-2 flex flex-wrap gap-2" role="radiogroup" aria-label={t("calendar.eventColor")}>{FOLDER_COLOR_OPTIONS.map((option) => <button key={option.value} type="button" role="radio" aria-label={t(folderColorKeys[option.value])} aria-checked={form.color === option.value} onClick={() => onChange({ ...form, color: option.value })} className={clsx("flex h-11 w-11 items-center justify-center rounded-full border-2 border-white ring-2 lg:h-8 lg:w-8", form.color === option.value ? "ring-neutral-800" : "ring-transparent hover:ring-neutral-300")} style={{ backgroundColor: option.value }}>{form.color === option.value && <span className="h-2 w-2 rounded-full bg-white" />}</button>)}</div></fieldset></div>}
				</section>
				<section className={sectionClass}><button type="button" onClick={() => toggle("duration")} aria-expanded={activeSection === "duration"} className={headingClass}><span>{t("booking.editor.duration")}</span><ChevronDown className={clsx("h-5 w-5 text-neutral-500 transition-transform", activeSection === "duration" && "rotate-180")} /></button>{activeSection === "duration" ? <div className="mt-4"><Select aria-label={t("booking.editor.meetingLength")} containerClassName="contents" value={[15, 30, 45, 60].includes(form.durationMinutes) ? form.durationMinutes : "custom"} onChange={(event) => onChange({ ...form, durationMinutes: event.target.value === "custom" ? 90 : Number(event.target.value) })} className={fieldClass}><option value={15}>{t("booking.editor.minutes15")}</option><option value={30}>{t("booking.editor.minutes30")}</option><option value={45}>{t("booking.editor.minutes45")}</option><option value={60}>{t("booking.editor.hour1")}</option><option value="custom">{t("booking.editor.custom")}</option></Select>{![15, 30, 45, 60].includes(form.durationMinutes) && <Input aria-label={t("booking.editor.customMinutes")} type="number" min={5} max={480} step={5} value={form.durationMinutes} onChange={(event) => onChange({ ...form, durationMinutes: Number(event.target.value) })} className="mt-3" />}</div> : <button type="button" onClick={() => toggle("duration")} className="mt-2 flex min-h-11 w-full items-center gap-2 py-1 text-left text-sm text-neutral-500 lg:min-h-0 lg:py-0"><Clock3 className="h-4 w-4" />{durationLabel(form.durationMinutes, t)}</button>}</section>
				<section className={sectionClass}><button type="button" onClick={() => toggle("location")} aria-expanded={activeSection === "location"} className={headingClass}><span>{t("booking.editor.location")}</span><ChevronDown className={clsx("h-5 w-5 text-neutral-500 transition-transform", activeSection === "location" && "rotate-180")} /></button>{activeSection === "location" ? <Input aria-label={t("booking.editor.location")} value={form.location} onChange={(event) => onChange({ ...form, location: event.target.value })} placeholder={t("booking.editor.locationPlaceholder")} maxLength={240} className="mt-4" /> : <button type="button" onClick={() => toggle("location")} className="mt-2 flex min-h-11 w-full items-center gap-2 py-1 text-left text-sm text-neutral-500 lg:min-h-0 lg:py-0"><MapPin className="h-4 w-4" />{form.location || t("booking.noLocation")}</button>}</section>
				<section className={sectionClass}><button type="button" onClick={() => toggle("availability")} aria-expanded={activeSection === "availability"} className={headingClass}><span>{t("booking.editor.availability")}</span><ChevronDown className={clsx("h-5 w-5 text-neutral-500 transition-transform", activeSection === "availability" && "rotate-180")} /></button>{activeSection === "availability" ? <div className="mt-4 min-w-0 space-y-4"><fieldset aria-label={t("booking.editor.availableDays")}><div className="flex flex-wrap gap-1">{WEEKDAYS.map((day) => <button key={day} type="button" aria-label={t(`weekday.${day}` as TranslationKey)} aria-pressed={form.weekdays.includes(day)} onClick={() => {
						const weekdays = form.weekdays.includes(day) ? form.weekdays.filter((value) => value !== day) : [...form.weekdays, day].sort();
						const weekdayRanges = Object.fromEntries(Object.entries(form.weekdayRanges).filter(([value]) => weekdays.includes(Number(value))));
						onChange({ ...form, weekdays, weekdayRanges });
					}} className={clsx("min-h-11 rounded-full px-3.5 py-2 text-xs font-medium lg:min-h-0 lg:px-3 lg:py-1.5", form.weekdays.includes(day) ? "bg-blue-600 text-white" : "bg-neutral-100 text-neutral-600 hover:bg-neutral-200")}>{t(`calendar.weekdayShort.${day}` as TranslationKey)}</button>)}</div></fieldset>
					<div className="flex min-h-11 items-center justify-between gap-3 rounded-lg bg-surface-subtle px-3 py-2"><span className="text-sm font-medium text-fg-body">{t("booking.editor.differentHours")}</span><Switch checked={differentHours} aria-label={t("booking.editor.differentHours")} onCheckedChange={(checked) => {
						setDifferentHours(checked);
						const weekdayRanges = checked ? Object.fromEntries(form.weekdays.map((day) => [day, form.weekdayRanges[day] ?? form.timeRanges])) : {};
						onChange({ ...form, weekdayRanges });
					}} /></div>
					<div className="mt-2 flex min-w-0 flex-col gap-2 lg:flex-row lg:gap-8"><p className="mt-3 shrink-0 text-sm font-medium text-neutral-700">{t("booking.editor.times")}</p>
						<div className="min-w-0 flex-1"><TimeRangesEditor ranges={form.timeRanges} durationMinutes={form.durationMinutes} onChange={(timeRanges) => onChange({ ...form, timeRanges })} /></div>
					</div>
					{differentHours && <div className="min-w-0 space-y-3">{form.weekdays.map((day) => <div key={day} className="min-w-0 rounded-xl border border-line p-3"><p className="text-sm font-medium text-fg-body">{t(`weekday.${day}` as TranslationKey)}</p><div className="mt-2 min-w-0"><TimeRangesEditor ranges={form.weekdayRanges[day] ?? form.timeRanges} durationMinutes={form.durationMinutes} onChange={(ranges) => onChange({ ...form, weekdayRanges: { ...form.weekdayRanges, [day]: ranges } })} /></div></div>)}</div>}
					<p className="text-xs text-neutral-500">{t("booking.editor.timesUse", { zone: form.timeZone })}</p></div> : <button type="button" onClick={() => toggle("availability")} className="mt-2 flex min-h-11 w-full items-center gap-2 py-1 text-left text-sm text-neutral-500 lg:min-h-0 lg:py-0"><CalendarDays className="h-4 w-4 shrink-0" />{formAvailabilityLabel(form, t)}</button>}</section>
				<BookingRulesSection form={form} activeSection={activeSection} onToggle={toggle} onChange={onChange} />
				<BookingDateOverridesSection form={form} activeSection={activeSection} onToggle={toggle} onChange={onChange} onOpenCalendar={() => setCalendarOpen(true)} />
				<section className={sectionClass}>
					<button type="button" onClick={() => toggle("host")} aria-expanded={activeSection === "host"} className={headingClass}><span>{t("booking.editor.host")}</span><ChevronDown className={clsx("h-5 w-5 text-neutral-500 transition-transform", activeSection === "host" && "rotate-180")} /></button>
					{activeSection === "host" ? <div className="mt-4 space-y-4">
						<div className="space-y-2">{form.hostIds.map((id) => { const host = hosts.find((item) => item.id === id); const isCurrentUser = id === currentUserId; return <div key={id} className="flex items-center gap-3 rounded-xl bg-neutral-50 px-3 py-2">{host ? <BookingHostAvatar host={host} currentUserId={currentUserId} /> : <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-neutral-200 text-neutral-500"><UserRound className="h-4 w-4" /></span>}<span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium text-neutral-900">{host?.name || t("booking.editor.unavailableUser")}{isCurrentUser ? t("booking.editor.you") : ""}</span><span className="block truncate text-xs text-neutral-500">{host?.email}</span></span>{!isCurrentUser && <button type="button" onClick={() => onChange({ ...form, hostIds: form.hostIds.filter((hostId) => hostId !== id) })} className="min-h-11 text-xs font-medium text-neutral-500 hover:text-red-600 lg:min-h-0">{t("resend.remove")}</button>}</div>; })}</div>
						{canManageHosts && <form onSubmit={(event) => { event.preventDefault(); const match = matchBookingHost(hosts, hostQuery, t); if (!match.host) { setHostError(match.error); return; } if (form.hostIds.includes(match.host.id)) { setHostError(t("booking.editor.alreadyHost")); return; } if (form.hostIds.length >= 20) { setHostError(t("booking.editor.maxHosts")); return; } onChange({ ...form, hostIds: [...form.hostIds, match.host.id] }); setHostQuery(""); setHostError(""); }}><label htmlFor="booking-host-input" className="block text-sm font-medium text-neutral-700">{t("booking.editor.addHost")}</label><div className="mt-2 flex flex-wrap gap-2 sm:flex-nowrap"><Input id="booking-host-input" value={hostQuery} onChange={(event) => { setHostQuery(event.target.value); setHostError(""); }} placeholder={t("booking.editor.nameOrEmail")} autoComplete="off" aria-invalid={!!hostError} aria-describedby={hostError ? "booking-host-error" : undefined} className="min-w-0 flex-1" /><Button type="submit" variant="outline" className="min-h-11 shrink-0 rounded-full lg:min-h-0">{t("booking.editor.add")}</Button></div>{hostError && <p id="booking-host-error" role="alert" className="mt-2 text-xs text-red-600">{hostError}</p>}</form>}
					</div> : <button type="button" onClick={() => toggle("host")} className="mt-2 flex min-h-11 w-full items-center gap-2 py-1 text-left text-sm text-neutral-500 lg:min-h-0 lg:py-0"><span className="flex shrink-0 -space-x-1">{form.hostIds.slice(0, 3).map((id) => { const host = hosts.find((item) => item.id === id); return host ? <BookingHostAvatar key={id} host={host} currentUserId={currentUserId} size="small" /> : <span key={id} className="flex h-5 w-5 items-center justify-center rounded-full bg-neutral-200"><UserRound className="h-3 w-3" /></span>; })}</span><span className="truncate">{form.hostIds.map((id) => hosts.find((host) => host.id === id)?.name ?? t("booking.editor.userFallback")).join(", ")}</span></button>}
				</section>
				<section className={sectionClass}>
					<button type="button" onClick={() => toggle("confirmation")} aria-expanded={activeSection === "confirmation"} className={headingClass}><span>{t("booking.editor.confirmation")}</span><ChevronDown className={clsx("h-5 w-5 text-neutral-500 transition-transform", activeSection === "confirmation" && "rotate-180")} /></button>
					{activeSection === "confirmation" ? <div className="mt-4 space-y-4">
						<p className="text-xs text-neutral-500">{t("booking.editor.confirmationHint")}</p>
						<label className="block text-sm font-medium text-neutral-700">{t("booking.editor.confirmationSubject")}<Input value={form.confirmationSubject} onChange={(event) => onChange({ ...form, confirmationSubject: event.target.value })} placeholder={DEFAULT_CONFIRMATION_SUBJECT} maxLength={CONFIRMATION_SUBJECT_MAX} className="mt-2" /></label>
						<label className="block text-sm font-medium text-neutral-700">{t("booking.editor.confirmationBody")}<Textarea ref={confirmationBodyRef} value={form.confirmationBody} onChange={(event) => onChange({ ...form, confirmationBody: event.target.value })} placeholder={DEFAULT_CONFIRMATION_BODY} maxLength={CONFIRMATION_BODY_MAX} rows={10} className="mt-2 resize-y" /></label>
						{(!form.confirmationSubject || !form.confirmationBody) && <Button type="button" variant="outline" onClick={() => onChange({ ...form, confirmationSubject: form.confirmationSubject || DEFAULT_CONFIRMATION_SUBJECT, confirmationBody: form.confirmationBody || DEFAULT_CONFIRMATION_BODY })} className="h-11 rounded-full px-3 text-xs lg:h-8">{t("booking.editor.confirmationUseDefault")}</Button>}
						<div><p className="text-xs font-medium text-neutral-700">{t("booking.editor.confirmationPlaceholders")}</p><div className="mt-2 flex flex-wrap gap-1.5">{BOOKING_TEMPLATE_PLACEHOLDERS.map((name) => <button key={name} type="button" onClick={() => insertPlaceholder(name)} className="min-h-11 rounded-full bg-neutral-100 px-3 py-2 font-mono text-xs text-neutral-700 hover:bg-neutral-200 lg:min-h-0 lg:px-2.5 lg:py-1">{`{${name}}`}</button>)}</div></div>
					</div> : <button type="button" onClick={() => toggle("confirmation")} className="mt-2 flex min-h-11 w-full items-center gap-2 py-1 text-left text-sm text-neutral-500 lg:min-h-0 lg:py-0"><Mail className="h-4 w-4" />{form.confirmationSubject || form.confirmationBody ? t("booking.editor.confirmationCustom") : t("booking.editor.confirmationDefault")}</button>}
				</section>
			</div>
			<AvailabilityYearDialog open={calendarOpen} onOpenChange={setCalendarOpen} eventId={editingId} form={form} currentUserId={currentUserId} onChange={onChange} />
			<div className="relative flex flex-wrap shrink-0 items-center justify-end gap-2 border-t border-line bg-white px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">{editingId && <div className="relative"><Button type="button" variant="outline" onClick={() => setMoreOpen((value) => !value)} className="h-11 rounded-full px-3 lg:h-9"><MoreHorizontal className="h-4 w-4" />{t("booking.editor.more")}</Button>{moreOpen && <div className="absolute bottom-full right-0 z-20 mb-2 w-40 rounded-xl border border-neutral-200 bg-white p-1 shadow-lg"><button type="button" onClick={() => { setMoreOpen(false); onToggleEnabled(); }} className="block w-full min-h-11 rounded-lg px-3 py-2.5 text-left text-sm lg:min-h-0 lg:py-2 hover:bg-neutral-100">{form.enabled ? t("booking.turnOff") : t("booking.turnOn")}</button><button type="button" onClick={() => { setMoreOpen(false); onDelete(); }} className="block w-full min-h-11 rounded-lg px-3 py-2.5 text-left text-sm lg:min-h-0 lg:py-2 text-red-600 hover:bg-red-50">{t("common.delete")}</button></div>}</div>}<Button type="button" variant="ghost" disabled={saving} onClick={onClose} className="h-11 rounded-full px-4 lg:h-9">{t("common.cancel")}</Button><Button type="button" disabled={saving} onClick={onSave} className="h-11 rounded-full px-4 lg:h-9">{saving ? t("common.saving") : editingId ? t("settings.mailbox.saveChanges") : t("booking.editor.create")}</Button></div>
		</div>
	</aside>;
}
