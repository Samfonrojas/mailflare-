"use client";

import { useRef, useState } from "react";
import { CalendarDays, ChevronDown, Clock3, Mail, MapPin, Plus, Trash2, UserRound } from "@/components/icons";
import { BOOKING_TEMPLATE_PLACEHOLDERS, CONFIRMATION_BODY_MAX, CONFIRMATION_SUBJECT_MAX, DEFAULT_CONFIRMATION_BODY, DEFAULT_CONFIRMATION_SUBJECT } from "@/lib/booking/confirmation-utils";
import clsx from "clsx";
import { useLanguage } from "@/components/language-provider";
import { folderColorKeys } from "@/lib/folders/color-keys";
import type { TranslationKey } from "@/lib/i18n/types";
import { Alert, Button, Field, IconButton, Input, Select, Switch, Textarea } from "@/design-system";
import { FOLDER_COLOR_OPTIONS } from "@/lib/folders/colors";
import { slugifyBookingName } from "@/lib/booking/utils";
import type { BookingTimeRange } from "@/lib/booking/types";
import { BOOKING_DURATION_OPTIONS } from "@/lib/booking/minutes";
import type { BookingEditorProps } from "./editor-types";
import type { BookingEditorSection } from "./types";
import { bookingFormWithName, durationLabel, formAvailabilityLabel, matchBookingHost, nextBookingTimeRange, WEEKDAYS } from "./utils";
import { BookingHostAvatar } from "./booking-host-avatar";
import { AvailabilityYearDialog } from "./availability-year";
import { BookingDateOverridesSection, BookingRulesSection } from "./booking-rules-sections";

const SECTIONS = ["event", "duration", "location", "availability", "rules", "overrides", "host", "confirmation"] as const;
type OpenSection = (typeof SECTIONS)[number];

const sectionClass = "border-b border-line-subtle px-5 py-5";
const headingClass = "h-auto w-full justify-between gap-3 rounded-none px-0 py-0 text-left text-base font-semibold text-fg hover:bg-transparent";
const summaryClass = "mt-2 h-auto w-full justify-start gap-2 rounded-none px-0 py-0 text-left text-sm font-normal text-fg-muted hover:bg-transparent";
const chevronClass = "h-5 w-5 shrink-0 text-fg-muted transition-transform";
const legendClass = "text-sm font-medium text-fg-body";

function TimeRangesEditor({ ranges, durationMinutes, onChange }: { ranges: BookingTimeRange[]; durationMinutes: number; onChange: (ranges: BookingTimeRange[]) => void }) {
	const { t } = useLanguage();
	return <div className="space-y-2">
		{ranges.map((range, index) => <div key={index} className="flex w-full flex-wrap items-center gap-2">
			<Input type="time" step={900} aria-label={`${t("calendar.from")} ${index + 1}`} value={range.startTime} onChange={(event) => onChange(ranges.map((item, itemIndex) => itemIndex === index ? { ...item, startTime: event.target.value } : item))} className="w-28 shrink-0" />
			<Input type="time" step={900} aria-label={`${t("calendar.to")} ${index + 1}`} value={range.endTime} onChange={(event) => onChange(ranges.map((item, itemIndex) => itemIndex === index ? { ...item, endTime: event.target.value } : item))} className="w-28 shrink-0" />
			<IconButton aria-label={t("booking.editor.removeTime", { n: index + 1 })} disabled={ranges.length === 1} onClick={() => onChange(ranges.filter((_, itemIndex) => itemIndex !== index))}><Trash2 className="h-4 w-4" aria-hidden="true" /></IconButton>
		</div>)}
		<Button type="button" variant="ghost" size="sm" disabled={ranges.length >= 12} onClick={() => onChange([...ranges, nextBookingTimeRange(ranges, durationMinutes)])}><Plus className="h-4 w-4" aria-hidden="true" />{t("booking.editor.addTime")}</Button>
	</div>;
}

export function BookingEditor({ form, open, editingId, username, hosts, canManageHosts, currentUserId, saving, onChange, onClose, onSave, onClosed }: BookingEditorProps) {
	const { t } = useLanguage();
	const [openSections, setOpenSections] = useState<Set<OpenSection>>(() => new Set(SECTIONS));
	const [nameEditing, setNameEditing] = useState(false);
	const [hostQuery, setHostQuery] = useState("");
	const [hostError, setHostError] = useState("");
	const [calendarOpen, setCalendarOpen] = useState(false);
	const [differentHours, setDifferentHours] = useState(() => Object.keys(form.weekdayRanges).length > 0);
	// Opening the editor, or switching it to another booking, starts from a fully expanded, clean panel.
	const [shownFor, setShownFor] = useState({ editingId, open });
	if (shownFor.editingId !== editingId || shownFor.open !== open) {
		setShownFor({ editingId, open });
		if (open) { setOpenSections(new Set(SECTIONS)); setNameEditing(false); setHostQuery(""); setHostError(""); setDifferentHours(Object.keys(form.weekdayRanges).length > 0); }
	}
	const isOpen = (section: OpenSection) => openSections.has(section);
	const openSection = (section: OpenSection) => setOpenSections((current) => current.has(section) ? current : new Set(current).add(section));
	const toggle = (section: BookingEditorSection) => {
		if (!section || section === "calendar") return;
		const target = section as OpenSection;
		setOpenSections((current) => {
			const next = new Set(current);
			if (next.has(target)) next.delete(target);
			else next.add(target);
			return next;
		});
	};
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
	const slugHint = `/c/${username || t("booking.editor.yourName")}/${form.slug || t("booking.editor.eventSlug")}`;

	return <aside aria-label={t("booking.editor.details")} aria-hidden={!open} inert={!open} onTransitionEnd={(event) => { if (event.target === event.currentTarget && event.propertyName === "width" && !open) onClosed(); }} className={clsx("relative h-full shrink-0 overflow-hidden transition-[width] duration-300 ease-in-out motion-reduce:transition-none", open ? "w-full sm:w-96" : "w-0")}>
		<div className={clsx("flex h-full w-full max-w-sm flex-col overflow-hidden rounded-t-2xl bg-surface shadow-2xl transition-transform duration-300 ease-in-out motion-reduce:transition-none", open ? "translate-x-0" : "translate-x-full")}>
			<div className="min-h-0 flex-1 overflow-y-auto overscroll-contain scrollbar-gutter-stable">
				<section className={sectionClass}>
					<div className="flex items-center gap-3">
						<Button type="button" variant="ghost" onClick={() => openSection("event")} aria-label={t("booking.editor.editColor")} className="h-6 w-6 shrink-0 rounded-full border border-line p-0 hover:bg-transparent" style={{ backgroundColor: form.color }} />
						{nameEditing
							? <Input autoFocus aria-label={t("booking.editor.meetingName")} value={form.name} onChange={(event) => onChange(bookingFormWithName(form, event.target.value))} onBlur={() => setNameEditing(false)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === "Escape") setNameEditing(false); }} placeholder={t("booking.editor.newMeeting")} maxLength={120} className="min-w-0 flex-1 cursor-text bg-surface-muted text-xl font-semibold" />
							: <Button type="button" variant="ghost" onClick={() => { openSection("event"); setNameEditing(true); }} className={clsx("h-auto min-w-0 flex-1 justify-start whitespace-normal break-words rounded-lg px-0 py-0 text-left text-xl font-semibold text-fg hover:bg-transparent hover:text-accent", isOpen("event") && "bg-surface-muted px-2 py-1 hover:bg-surface-muted")}>{form.name || t("booking.editor.newMeeting")}</Button>}
						<IconButton aria-label={t("booking.editor.toggleDetails")} aria-expanded={isOpen("event")} onClick={() => toggle("event")}><ChevronDown className={clsx(chevronClass, isOpen("event") && "rotate-180")} aria-hidden="true" /></IconButton>
					</div>
					{isOpen("event") && <div className="mt-5 space-y-4">
						<Field label={t("booking.editor.slug")} htmlFor="booking-slug" spacing="sm">
							<Input id="booking-slug" value={form.slug} onChange={(event) => onChange({ ...form, slug: slugifyBookingName(event.target.value) })} placeholder={t("booking.editor.slugPlaceholder")} maxLength={80} />
							<p className="break-all text-xs text-fg-muted">{slugHint}</p>
						</Field>
						<Field label={t("calendar.description")} htmlFor="booking-description" spacing="sm">
							<Textarea id="booking-description" value={form.description} onChange={(event) => onChange({ ...form, description: event.target.value })} placeholder={t("booking.editor.descriptionPlaceholder")} maxLength={2000} rows={4} className="resize-y" />
						</Field>
						<fieldset>
							<legend className={legendClass}>{t("booking.editor.color")}</legend>
							<div className="mt-2 flex flex-wrap gap-2" role="radiogroup" aria-label={t("calendar.eventColor")}>
								{FOLDER_COLOR_OPTIONS.map((option) => <Button key={option.value} type="button" role="radio" aria-label={t(folderColorKeys[option.value])} aria-checked={form.color === option.value} onClick={() => onChange({ ...form, color: option.value })} variant="ghost" className={clsx("flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 border-surface p-0 ring-2 hover:bg-transparent", form.color === option.value ? "ring-fg" : "ring-transparent hover:ring-line-strong")} style={{ backgroundColor: option.value }}>
									{form.color === option.value && <span className="h-2 w-2 rounded-full bg-surface" />}
								</Button>)}
							</div>
						</fieldset>
					</div>}
				</section>
				<section className={sectionClass}>
					<Button type="button" variant="ghost" onClick={() => toggle("duration")} aria-expanded={isOpen("duration")} className={headingClass}>
						<span>{t("booking.editor.duration")}</span>
						<ChevronDown className={clsx(chevronClass, isOpen("duration") && "rotate-180")} aria-hidden="true" />
					</Button>
					{isOpen("duration") ? <div className="mt-4">
						<Field label={t("booking.editor.meetingLength")} htmlFor="booking-duration" spacing="sm">
							<Select id="booking-duration" containerClassName="w-full" value={BOOKING_DURATION_OPTIONS.includes(form.durationMinutes) ? form.durationMinutes : "custom"} onChange={(event) => onChange({ ...form, durationMinutes: event.target.value === "custom" ? 90 : Number(event.target.value) })}>
								{BOOKING_DURATION_OPTIONS.map((minutes) => <option key={minutes} value={minutes}>{minutes === 60 ? t("booking.editor.hour1") : `${minutes} ${t("booking.editor.minutes")}`}</option>)}
								<option value="custom">{t("booking.editor.custom")}</option>
							</Select>
						</Field>
						{!BOOKING_DURATION_OPTIONS.includes(form.durationMinutes) && <Input aria-label={t("booking.editor.customMinutes")} type="number" min={5} max={480} step={5} value={form.durationMinutes} onChange={(event) => onChange({ ...form, durationMinutes: Number(event.target.value) })} className="mt-3" />}
					</div> : <Button type="button" variant="ghost" onClick={() => toggle("duration")} className={summaryClass}><Clock3 className="h-4 w-4 shrink-0" aria-hidden="true" />{durationLabel(form.durationMinutes, t)}</Button>}
				</section>
				<section className={sectionClass}>
					<Button type="button" variant="ghost" onClick={() => toggle("location")} aria-expanded={isOpen("location")} className={headingClass}>
						<span>{t("booking.editor.location")}</span>
						<ChevronDown className={clsx(chevronClass, isOpen("location") && "rotate-180")} aria-hidden="true" />
					</Button>
					{isOpen("location") ? <div className="mt-4">
						<Field label={t("booking.editor.location")} htmlFor="booking-location" spacing="sm">
							<Input id="booking-location" value={form.location} onChange={(event) => onChange({ ...form, location: event.target.value })} placeholder={t("booking.editor.locationPlaceholder")} maxLength={240} />
						</Field>
					</div> : <Button type="button" variant="ghost" onClick={() => toggle("location")} className={summaryClass}><MapPin className="h-4 w-4 shrink-0" aria-hidden="true" />{form.location || t("booking.noLocation")}</Button>}
				</section>
				<section className={sectionClass}>
					<Button type="button" variant="ghost" onClick={() => toggle("availability")} aria-expanded={isOpen("availability")} className={headingClass}>
						<span>{t("booking.editor.availability")}</span>
						<ChevronDown className={clsx(chevronClass, isOpen("availability") && "rotate-180")} aria-hidden="true" />
					</Button>
					{isOpen("availability") ? <div className="mt-4 space-y-4">
						<fieldset aria-label={t("booking.editor.availableDays")}>
							<div className="flex flex-wrap gap-1">{WEEKDAYS.map((day) => <Button key={day} type="button" size="sm" variant={form.weekdays.includes(day) ? "default" : "outline"} aria-label={t(`weekday.${day}` as TranslationKey)} aria-pressed={form.weekdays.includes(day)} onClick={() => {
								const weekdays = form.weekdays.includes(day) ? form.weekdays.filter((value) => value !== day) : [...form.weekdays, day].sort();
								const weekdayRanges = Object.fromEntries(Object.entries(form.weekdayRanges).filter(([value]) => weekdays.includes(Number(value))));
								onChange({ ...form, weekdays, weekdayRanges });
							}} className="rounded-full px-3 text-xs">{t(`calendar.weekdayShort.${day}` as TranslationKey)}</Button>)}</div>
						</fieldset>
						<div className="flex items-center justify-between gap-3 rounded-lg bg-surface-subtle px-3 py-2">
							<span className="text-sm font-medium text-fg-body">{t("booking.editor.differentHours")}</span>
							<Switch checked={differentHours} aria-label={t("booking.editor.differentHours")} onCheckedChange={(checked) => {
								setDifferentHours(checked);
								const weekdayRanges = checked ? Object.fromEntries(form.weekdays.map((day) => [day, form.weekdayRanges[day] ?? form.timeRanges])) : {};
								onChange({ ...form, weekdayRanges });
							}} />
						</div>
						<div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:gap-8">
							<p className="text-sm font-medium text-fg-body sm:mt-3">{t("booking.editor.times")}</p>
							<div className="flex min-w-0 flex-1 flex-col items-start"><TimeRangesEditor ranges={form.timeRanges} durationMinutes={form.durationMinutes} onChange={(timeRanges) => onChange({ ...form, timeRanges })} /></div>
						</div>
						{differentHours && <div className="space-y-3">{form.weekdays.map((day) => <div key={day} className="rounded-xl border border-line p-3">
							<p className="text-sm font-medium text-fg-body">{t(`weekday.${day}` as TranslationKey)}</p>
							<div className="mt-2"><TimeRangesEditor ranges={form.weekdayRanges[day] ?? form.timeRanges} durationMinutes={form.durationMinutes} onChange={(ranges) => onChange({ ...form, weekdayRanges: { ...form.weekdayRanges, [day]: ranges } })} /></div>
						</div>)}</div>}
						<p className="text-xs text-fg-muted">{t("booking.editor.timesUse", { zone: form.timeZone })}</p>
					</div> : <Button type="button" variant="ghost" onClick={() => toggle("availability")} className={summaryClass}><CalendarDays className="h-4 w-4 shrink-0" aria-hidden="true" />{formAvailabilityLabel(form, t)}</Button>}
				</section>
				<BookingRulesSection form={form} activeSection={isOpen("rules") ? "rules" : null} onToggle={toggle} onChange={onChange} />
				<BookingDateOverridesSection form={form} activeSection={isOpen("overrides") ? "overrides" : null} onToggle={toggle} onChange={onChange} onOpenCalendar={() => setCalendarOpen(true)} />
				<section className={sectionClass}>
					<Button type="button" variant="ghost" onClick={() => toggle("host")} aria-expanded={isOpen("host")} className={headingClass}>
						<span>{t("booking.editor.host")}</span>
						<ChevronDown className={clsx(chevronClass, isOpen("host") && "rotate-180")} aria-hidden="true" />
					</Button>
					{isOpen("host") ? <div className="mt-4 space-y-4">
						<div className="space-y-2">{form.hostIds.map((id) => {
							const host = hosts.find((item) => item.id === id);
							const isCurrentUser = id === currentUserId;
							return <div key={id} className="flex items-center gap-3 rounded-xl bg-surface-subtle px-3 py-2">
								{host ? <BookingHostAvatar host={host} currentUserId={currentUserId} /> : <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-muted text-fg-muted"><UserRound className="h-4 w-4" aria-hidden="true" /></span>}
								<span className="min-w-0 flex-1">
									<span className="block truncate text-sm font-medium text-fg">{host?.name || t("booking.editor.unavailableUser")}{isCurrentUser ? t("booking.editor.you") : ""}</span>
									<span className="block truncate text-xs text-fg-muted">{host?.email}</span>
								</span>
								{!isCurrentUser && <Button type="button" variant="ghost" size="sm" onClick={() => onChange({ ...form, hostIds: form.hostIds.filter((hostId) => hostId !== id) })} className="h-auto shrink-0 px-1 text-xs text-fg-muted hover:text-danger">{t("resend.remove")}</Button>}
							</div>;
						})}</div>
						{canManageHosts && <form onSubmit={(event) => { event.preventDefault(); const match = matchBookingHost(hosts, hostQuery, t); if (!match.host) { setHostError(match.error); return; } if (form.hostIds.includes(match.host.id)) { setHostError(t("booking.editor.alreadyHost")); return; } if (form.hostIds.length >= 20) { setHostError(t("booking.editor.maxHosts")); return; } onChange({ ...form, hostIds: [...form.hostIds, match.host.id] }); setHostQuery(""); setHostError(""); }}>
							<Field label={t("booking.editor.addHost")} htmlFor="booking-host-input" spacing="sm">
								<div className="flex gap-2">
									<Input id="booking-host-input" value={hostQuery} onChange={(event) => { setHostQuery(event.target.value); setHostError(""); }} placeholder={t("booking.editor.nameOrEmail")} autoComplete="off" aria-invalid={!!hostError} aria-describedby={hostError ? "booking-host-error" : undefined} className="min-w-0 flex-1" />
									<Button type="submit" variant="outline" className="shrink-0 rounded-full">{t("booking.editor.add")}</Button>
								</div>
							</Field>
							{hostError && <Alert tone="danger" id="booking-host-error" role="alert" className="mt-2">{hostError}</Alert>}
						</form>}
					</div> : <Button type="button" variant="ghost" onClick={() => toggle("host")} className={summaryClass}>
						<span className="flex shrink-0 -space-x-1">{form.hostIds.slice(0, 3).map((id) => {
							const host = hosts.find((item) => item.id === id);
							return host ? <BookingHostAvatar key={id} host={host} currentUserId={currentUserId} size="small" /> : <span key={id} className="flex h-5 w-5 items-center justify-center rounded-full bg-surface-muted"><UserRound className="h-3 w-3" aria-hidden="true" /></span>;
						})}</span>
						<span className="truncate">{form.hostIds.map((id) => hosts.find((host) => host.id === id)?.name ?? t("booking.editor.userFallback")).join(", ")}</span>
					</Button>}
				</section>
				<section className={sectionClass}>
					<Button type="button" variant="ghost" onClick={() => toggle("confirmation")} aria-expanded={isOpen("confirmation")} className={headingClass}>
						<span>{t("booking.editor.confirmation")}</span>
						<ChevronDown className={clsx(chevronClass, isOpen("confirmation") && "rotate-180")} aria-hidden="true" />
					</Button>
					{isOpen("confirmation") ? <div className="mt-4 space-y-4">
						<p className="text-xs text-fg-muted">{t("booking.editor.confirmationHint")}</p>
						<Field label={t("booking.editor.confirmationSubject")} htmlFor="booking-confirmation-subject" spacing="sm">
							<Input id="booking-confirmation-subject" value={form.confirmationSubject} onChange={(event) => onChange({ ...form, confirmationSubject: event.target.value })} placeholder={DEFAULT_CONFIRMATION_SUBJECT} maxLength={CONFIRMATION_SUBJECT_MAX} />
						</Field>
						<Field label={t("booking.editor.confirmationBody")} htmlFor="booking-confirmation-body" spacing="sm">
							<Textarea id="booking-confirmation-body" ref={confirmationBodyRef} value={form.confirmationBody} onChange={(event) => onChange({ ...form, confirmationBody: event.target.value })} placeholder={DEFAULT_CONFIRMATION_BODY} maxLength={CONFIRMATION_BODY_MAX} rows={10} className="resize-y" />
						</Field>
						{(!form.confirmationSubject || !form.confirmationBody) && <Button type="button" variant="outline" size="sm" onClick={() => onChange({ ...form, confirmationSubject: form.confirmationSubject || DEFAULT_CONFIRMATION_SUBJECT, confirmationBody: form.confirmationBody || DEFAULT_CONFIRMATION_BODY })}>{t("booking.editor.confirmationUseDefault")}</Button>}
						<div>
							<p className="text-xs font-medium text-fg-body">{t("booking.editor.confirmationPlaceholders")}</p>
							<div className="mt-2 flex flex-wrap gap-1.5">{BOOKING_TEMPLATE_PLACEHOLDERS.map((name) => <Button key={name} type="button" variant="secondary" size="sm" onClick={() => insertPlaceholder(name)} className="rounded-full font-mono text-xs">{`{${name}}`}</Button>)}</div>
						</div>
					</div> : <Button type="button" variant="ghost" onClick={() => toggle("confirmation")} className={summaryClass}><Mail className="h-4 w-4 shrink-0" aria-hidden="true" />{form.confirmationSubject || form.confirmationBody ? t("booking.editor.confirmationCustom") : t("booking.editor.confirmationDefault")}</Button>}
				</section>
			</div>
			<AvailabilityYearDialog open={calendarOpen} onOpenChange={setCalendarOpen} eventId={editingId} form={form} currentUserId={currentUserId} onChange={onChange} />
			<div className="relative flex shrink-0 items-center justify-end gap-2 border-t border-line bg-surface px-4 py-3">
				<Button type="button" variant="ghost" disabled={saving} onClick={onClose} className="h-9 rounded-full px-4">{t("common.cancel")}</Button>
				<Button type="button" disabled={saving} onClick={onSave} className="h-9 rounded-full px-4">{saving ? t("common.saving") : editingId ? t("settings.mailbox.saveChanges") : t("booking.editor.create")}</Button>
			</div>
		</div>
	</aside>;
}
