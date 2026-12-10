"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, CalendarDays, Check, ChevronLeft, ChevronRight, Clock3, Globe2, MapPin, Users } from "@/components/icons";
import { useLanguage } from "@/components/language-provider";
import { Alert, Button, Field, IconButton, Input, Select, Textarea } from "@/design-system";
import { useBranding } from "@/components/branding-provider";
import { RouteLoadingBar } from "@/components/route-loading-bar";
import { formatUserDate, getUserTimeZone } from "@/lib/time/utils";
import type { BookingSlot, PublicBookingEvent } from "../types";
import { bookingTimeZones, calendarDays, formatCalendarDate, localDateForSlot, moveMonth, readBookingPageSelection, submitPublicBooking, writeBookingPageSelection } from "./utils";
import { BookingDetailSkeleton } from "./booking-detail-skeleton";

export default function PublicBookingEventPage() {
	const { t } = useLanguage();
	const branding = useBranding();
	const params = useParams();
	const userId = typeof params.userId === "string" ? params.userId : undefined;
	const eventId = typeof params.eventId === "string" ? params.eventId : undefined;
	const username = typeof params.username === "string" ? params.username : undefined;
	const slug = typeof params.slug === "string" ? params.slug : undefined;
	const identifier = slug ?? eventId ?? "";
	const endpoint = `/api/public/booking/${encodeURIComponent(identifier)}${username ? `?username=${encodeURIComponent(username)}` : ""}`;
	const [event, setEvent] = useState<PublicBookingEvent | null>(null);
	const [hostName, setHostName] = useState("");
	const [slots, setSlots] = useState<BookingSlot[]>([]);
	const [timeZone, setTimeZone] = useState("UTC");
	const [month, setMonth] = useState("");
	const [selectedDate, setSelectedDate] = useState(() => new Date().toISOString().slice(0, 10));
	const [selectedSlot, setSelectedSlot] = useState<BookingSlot | null>(null);
	const [name, setName] = useState("");
	const [email, setEmail] = useState("");
	const [notes, setNotes] = useState("");
	const [loading, setLoading] = useState(true);
	const [submitting, setSubmitting] = useState(false);
	const [done, setDone] = useState(false);
	const [error, setError] = useState("");
	const slotsByDate = useMemo(() => {
		const grouped = new Map<string, BookingSlot[]>();
		for (const slot of slots) {
			const date = localDateForSlot(slot, timeZone);
			grouped.set(date, [...(grouped.get(date) ?? []), slot]);
		}
		return grouped;
	}, [slots, timeZone]);
	const availableDates = [...slotsByDate.keys()].sort();
	const todayDate = localDateForSlot({ startsAt: new Date().toISOString(), endsAt: "", localDate: "", time: "" }, timeZone);
	const visibleMonth = month || localDateForSlot({ startsAt: new Date().toISOString(), endsAt: "", localDate: "", time: "" }, timeZone).slice(0, 7);
	const firstMonth = availableDates[0]?.slice(0, 7);
	const lastMonth = availableDates.at(-1)?.slice(0, 7);
	const timeZones = useMemo(() => event ? bookingTimeZones(event.timeZone, timeZone) : [], [event, timeZone]);

	useEffect(() => {
		function restoreSelection() {
			const selection = readBookingPageSelection(window.location.search);
			const zone = selection.timeZone ?? getUserTimeZone();
			const viewerToday = localDateForSlot({ startsAt: new Date().toISOString(), endsAt: "", localDate: "", time: "" }, zone);
			const slot = slots.find((item) => item.startsAt === selection.slotStartsAt) ?? null;
			const date = slot ? localDateForSlot(slot, zone) : selection.date ?? viewerToday;
			setTimeZone(zone);
			setSelectedDate(date);
			setSelectedSlot(slot);
			setMonth(date.slice(0, 7));
			if (!loading || !selection.slotStartsAt) {
				if (selection.date !== date || (new URLSearchParams(window.location.search).has("slot") && !slot) || !selection.timeZone) writeBookingPageSelection(date, slot?.startsAt ?? null, zone, true);
			}
		}
		restoreSelection();
		window.addEventListener("popstate", restoreSelection);
		return () => window.removeEventListener("popstate", restoreSelection);
	}, [slots, loading]);

	useEffect(() => {
		let active = true;
		void fetch(endpoint).then(async (response) => {
			if (!response.ok) throw new Error();
			return response.json() as Promise<{ event: PublicBookingEvent; hostName: string; slots: BookingSlot[] }>;
		}).then((data) => {
			if (!active) return;
			if (userId && data.event.userId !== userId) throw new Error();
			setEvent(data.event);
			setHostName(data.hostName);
			setSlots(data.slots);
		}).catch(() => { if (active) setError(t("public.unavailable")); }).finally(() => { if (active) setLoading(false); });
		return () => { active = false; };
	}, [endpoint, userId, t]);

	async function refreshSlots() {
		try {
			const response = await fetch(endpoint);
			if (!response.ok) return;
			const data = await response.json() as { event: PublicBookingEvent; hostName: string; slots: BookingSlot[] };
			setEvent(data.event);
			setHostName(data.hostName);
			setSlots(data.slots);
			if (selectedSlot && !data.slots.some((slot) => slot.startsAt === selectedSlot.startsAt)) {
				setSelectedSlot(null);
				writeBookingPageSelection(selectedDate, null, timeZone, true);
			}
		} catch { /* Keep the current list when the refresh itself fails. */ }
	}

	async function book() {
		if (!selectedSlot) return;
		setSubmitting(true);
		setError("");
		try {
			await submitPublicBooking(endpoint, selectedSlot.startsAt, name, email, notes);
			setDone(true);
		} catch (cause) {
			// The API answers in Spanish; translate the slot-taken message and pass any other error through.
			const message = cause instanceof Error ? cause.message : "";
			setError(message === "Ese horario ya no está disponible." ? t("public.slotUnavailable") : message || t("public.bookFailed"));
			// A taken or newly blocked slot must disappear from the picker without a reload.
			void refreshSlots();
		} finally { setSubmitting(false); }
	}

	const backClass = "mb-5 inline-flex items-center gap-2 self-start text-fg-body max-sm:ml-4";

	return <main className="page-transition-enter min-h-dvh bg-canvas p-4 pt-[max(1rem,env(safe-area-inset-top))] pr-[max(1rem,env(safe-area-inset-right))] pl-[max(1rem,env(safe-area-inset-left))] text-fg max-sm:pr-[env(safe-area-inset-right)] max-sm:pb-[env(safe-area-inset-bottom)] max-sm:pl-[env(safe-area-inset-left)] sm:px-[max(1.5rem,env(safe-area-inset-left))] sm:pb-[max(1rem,env(safe-area-inset-bottom))] lg:h-dvh lg:overflow-hidden lg:pb-[env(safe-area-inset-bottom)]">
		<div className="mx-auto max-w-screen-2xl lg:flex lg:h-full lg:min-h-0 lg:flex-col">
			{loading && <RouteLoadingBar />}
			{selectedSlot && !done ? <Button type="button" variant="ghost" size="sm" onClick={() => { setSelectedSlot(null); setError(""); writeBookingPageSelection(selectedDate, null, timeZone, true); }} className={backClass}><ArrowLeft className="h-4 w-4" />{t("public.backToCalendar")}</Button> : <Button asChild variant="ghost" size="sm" className={backClass}>
				<Link href={username ? `/c/${username}` : `/book/${userId}`}><ArrowLeft className="h-4 w-4" />{t("public.allMeetings")}</Link>
			</Button>}
			{loading ? <BookingDetailSkeleton /> : !event ? <Alert tone="danger" role="alert">{error}</Alert> :
				<div className={`page-transition-enter grid overflow-hidden rounded-3xl border border-line-subtle bg-surface shadow-xl lg:min-h-0 lg:flex-1 ${selectedSlot || done ? "lg:grid-cols-[minmax(260px,1fr)_minmax(420px,2fr)]" : "lg:grid-cols-[minmax(240px,.95fr)_minmax(380px,1.65fr)_minmax(240px,.95fr)]"}`}>
					<aside className="flex min-w-0 flex-col border-b border-line p-7 max-sm:p-5 sm:p-9 lg:min-h-0 lg:overflow-y-auto lg:border-b-0 lg:border-r">
						<h1 className="text-xl font-semibold tracking-tight text-fg">{event.name}</h1>
						{event.description && <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-fg-body">{event.description}</p>}
						<div className="mt-4 space-y-5 border-t border-line-subtle pt-4 text-sm font-medium text-fg-body">
							<p className="flex items-start gap-3"><Clock3 size={18} className="shrink-0 text-fg-muted" />{t("public.minutes", { count: event.durationMinutes })}</p>
							{event.location && <p className="flex items-start gap-3"><MapPin size={18} className="shrink-0 text-fg-muted" />{event.location}</p>}
							{selectedSlot && <><p className="flex items-start gap-3"><CalendarDays size={18} className="shrink-0 text-fg-muted" /><span>{formatUserDate(selectedSlot.startsAt, { hour: "numeric", minute: "2-digit", hourCycle: "h23", timeZone })} – {formatUserDate(selectedSlot.endsAt, { hour: "numeric", minute: "2-digit", hourCycle: "h23", timeZone })}, {formatUserDate(selectedSlot.startsAt, { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone })}</span></p><p className="flex items-start gap-3"><Globe2 size={18} className="shrink-0 text-fg-muted" />{timeZone.replaceAll("_", " ")}</p><p className="flex items-start gap-3"><Users size={18} className="shrink-0 text-fg-muted" /><span>{t("public.slotsLeft", { count: selectedSlot.remaining })}</span></p></>}
							{hostName && <p className="flex items-start gap-3"><Users size={18} className="shrink-0 text-fg-muted" /><span>{hostName}</span></p>}
						</div>
						<span className="flex-1 max-sm:hidden" />
						<div className="flex min-w-0 items-center gap-3 max-sm:order-first max-sm:mb-5">
							<img src={branding.iconUrl} width={24} height={24} alt={branding.appName || "Mailflare"} />
							<span className="truncate font-semibold">{branding.appName}</span>
						</div>
					</aside>
					{done ? <section className="flex min-h-0 flex-col items-center justify-center px-8 py-20 text-center"><div className="mb-5 flex h-14 w-14 items-center justify-center rounded-full bg-success-tint text-success-accent"><Check className="h-7 w-7" /></div><h2 className="text-2xl font-semibold text-fg">{t("public.booked")}</h2><p className="mt-3 text-sm text-fg-muted">{t("public.scheduledFor", { when: selectedSlot ? formatUserDate(selectedSlot.startsAt, { dateStyle: "full", timeStyle: "short", timeZone }) : "" })}</p></section> : selectedSlot ?
						<form onSubmit={(formEvent) => { formEvent.preventDefault(); void book(); }} className="page-transition-enter min-h-0 space-y-6 overflow-y-auto p-7 max-sm:p-5 sm:p-10">
							<h2 className="text-2xl font-medium text-fg">{t("public.enterDetails")}</h2>
							<Field label={`${t("public.name")} *`} htmlFor="public-booking-name"><Input id="public-booking-name" required value={name} onChange={(input) => setName(input.target.value)} maxLength={120} autoComplete="name" /></Field>
							<Field label={`${t("public.email")} *`} htmlFor="public-booking-email"><Input id="public-booking-email" required type="email" value={email} onChange={(input) => setEmail(input.target.value)} maxLength={254} autoComplete="email" /></Field>
							<Field label={t("public.notes")} htmlFor="public-booking-notes"><Textarea id="public-booking-notes" value={notes} onChange={(input) => setNotes(input.target.value)} maxLength={2000} rows={4} className="resize-y" /></Field>
							{error && <Alert tone="danger" role="alert">{error}</Alert>}
							<Button type="submit" size="lg" disabled={submitting || !name.trim() || !email.trim()}>{submitting ? t("public.booking") : t("public.schedule")}</Button>
						</form> : <>
							<section className="page-transition-enter min-w-0 border-b border-line lg:min-h-0 lg:overflow-y-auto">
								<div className="mx-auto my-2 flex max-w-md items-center justify-between gap-3 px-5 md:mt-8"><h3 className="flex-1 text-lg font-semibold text-fg">{formatCalendarDate(`${visibleMonth}-01`, { month: "long", year: "numeric" })}</h3>
									<IconButton aria-label={t("public.prevMonth")} disabled={!firstMonth || moveMonth(visibleMonth, -1) < firstMonth} onClick={() => setMonth(moveMonth(visibleMonth, -1))}><ChevronLeft className="h-5 w-5" /></IconButton>
									<IconButton aria-label={t("public.nextMonth")} disabled={!lastMonth || moveMonth(visibleMonth, 1) > lastMonth} onClick={() => setMonth(moveMonth(visibleMonth, 1))}><ChevronRight className="h-5 w-5" /></IconButton>
								</div>
								<div className="mx-auto mt-6 grid max-w-md grid-cols-7 text-center text-sm text-fg-muted max-sm:px-5">{t("public.weekdayHeads").split("|").map((head) => <span key={head}>{head}</span>)}</div>
								<div className="mx-auto mt-2 mb-6 grid max-w-md grid-cols-7 max-sm:px-5">{calendarDays(visibleMonth).map((date, index) => <div key={date || `blank-${index}`} className="aspect-square min-w-0">{date && <Button type="button" variant="ghost" disabled={!slotsByDate.has(date) && date !== todayDate} onClick={() => { setSelectedDate(date); setError(""); writeBookingPageSelection(date, null, timeZone); }} aria-label={`${formatCalendarDate(date, { weekday: "long", month: "long", day: "numeric", year: "numeric" })}${date === todayDate ? t("public.today") : ""}${slotsByDate.has(date) ? t("public.availableTimes", { count: slotsByDate.get(date)?.length }) : t("public.noTimesDay")}`} aria-current={date === todayDate ? "date" : undefined} aria-pressed={selectedDate === date} className={`h-full w-full rounded-xl text-base ${selectedDate === date ? "bg-primary text-on-fill" : slotsByDate.has(date) || date === todayDate ? "text-accent-strong" : "text-fg-subtle"}`}><span className={`relative flex h-10 w-10 items-center justify-center rounded-full ${selectedDate === date ? "font-semibold" : slotsByDate.has(date) ? "bg-accent-tint font-medium" : ""} ${date === todayDate && selectedDate !== date ? "ring-2 ring-focus ring-offset-2" : ""}`}>{Number(date.slice(-2))}{date === todayDate && selectedDate === date && <span aria-hidden="true" className="absolute bottom-1 h-1 w-1 rounded-full bg-on-fill" />}</span></Button>}</div>)}</div>
							</section>
							<div className="mx-auto my-4 flex w-full max-w-md min-w-0 items-center gap-3 px-3 text-sm text-fg-body max-sm:px-5">
								<Globe2 aria-hidden="true" className="h-4 w-4 shrink-0 text-fg-muted" />
								<label htmlFor="booking-time-zone" className="shrink-0 whitespace-nowrap">{t("public.timeZone")}</label>
								<Select id="booking-time-zone" containerClassName="min-w-0 flex-1" value={timeZone} onChange={(input) => { const nextToday = localDateForSlot({ startsAt: new Date().toISOString(), endsAt: "", localDate: "", time: "" }, input.target.value); setTimeZone(input.target.value); setSelectedDate(nextToday); setMonth(nextToday.slice(0, 7)); writeBookingPageSelection(nextToday, null, input.target.value); }} className="h-10 w-full text-sm text-fg-body">{timeZones.map((zone) => <option key={zone} value={zone}>{zone.replaceAll("_", " ")}</option>)}</Select>
							</div>
							{slots.length === 0 && <p className="mt-6 text-sm text-fg-muted">{t("public.noTimes60")}</p>}
							<section className="page-transition-enter flex min-h-0 flex-col p-7 max-sm:p-5 sm:p-9 lg:overflow-hidden"><h3 className="mb-6 shrink-0 text-lg font-semibold text-fg">{formatCalendarDate(selectedDate, { weekday: "long", month: "short", day: "numeric" })}</h3><div className="min-h-0 max-h-[50dvh] flex-1 space-y-3 overflow-y-auto pr-1 lg:max-h-none">{(slotsByDate.get(selectedDate) ?? []).length === 0 ? <p className="text-sm text-fg-muted">{t("public.noTimesDate")}</p> : (slotsByDate.get(selectedDate) ?? []).map((slot) => <Button type="button" key={slot.startsAt} variant="outline" size="lg" onClick={() => { setSelectedSlot(slot); setError(""); writeBookingPageSelection(selectedDate, slot.startsAt, timeZone); }} className="h-11 w-full justify-center rounded-xl text-accent-strong">{formatUserDate(slot.startsAt, { hour: "numeric", minute: "2-digit", hour12: true, timeZone })}</Button>)}</div></section>
						</>}
					</div>}
		</div>
	</main>;
}
