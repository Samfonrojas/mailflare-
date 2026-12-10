"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { headerButtonClass, mobilePrimaryActionClass } from "@/components/page-header-utils";
import clsx from "clsx";
import { Ban, CalendarDays, Check, Clock3, Copy, ExternalLink, MapPin, MoreHorizontal, Plus } from "@/components/icons";
import toast from "react-hot-toast";
import { AppToaster } from "@/components/app-toaster";
import { useLanguage } from "@/components/language-provider";
import {
	Button,
	confirmDestructive,
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
	IconButton,
	Tooltip,
} from "@/design-system";
import { RouteLoadingBarPortal } from "@/components/route-loading-bar-portal";
import { authFetch } from "@/lib/auth/client";
import { getUserTimeZone } from "@/lib/time/utils";
import { useSidebar } from "@/components/sidebar-state";
import { UpcomingSidebar } from "../upcoming-sidebar";
import { BookingEditor } from "./booking-editor";
import { BookingListSkeleton } from "./booking-list-skeleton";
import { UnavailableTimesDialog } from "./unavailable-times";
import { visibleBookingEvents } from "./default-events";
import type { BookingEvent, BookingForm, BookingHost } from "./types";
import { availabilityLabel, durationLabel, emptyBookingForm, formFromEvent } from "./utils";

// The header slot is a node in the layout; it never changes once mounted, so there is nothing to subscribe to.
const subscribeToHeaderSlot = () => () => {};
const getHeaderSlot = () => document.getElementById("calendar-header-slot");
const getServerHeaderSlot = () => null;

const rowActionClass = "h-9 rounded-full px-3";

export default function BookingsPage() {
	const { t } = useLanguage();
	const headerTarget = useSyncExternalStore(subscribeToHeaderSlot, getHeaderSlot, getServerHeaderSlot);
	const { minimal: sidebarMinimal, mobile } = useSidebar();
	const minimal = sidebarMinimal || mobile;
	const [events, setEvents] = useState<BookingEvent[]>([]);
	const [username, setUsername] = useState("");
	const [hosts, setHosts] = useState<BookingHost[]>([]);
	const [canManageHosts, setCanManageHosts] = useState(false);
	const [currentUserId, setCurrentUserId] = useState("");
	const [loading, setLoading] = useState(true);
	const [editingId, setEditingId] = useState<string | null>(null);
	const [form, setForm] = useState<BookingForm | null>(null);
	const [panelOpen, setPanelOpen] = useState(false);
	const [saving, setSaving] = useState(false);
	const [menuId, setMenuId] = useState<string | null>(null);
	const [savingTemplateId, setSavingTemplateId] = useState<string | null>(null);
	const [blocksOpen, setBlocksOpen] = useState(false);
	const listEvents = visibleBookingEvents(events, currentUserId, getUserTimeZone());

	useEffect(() => {
		let active = true;
		void authFetch("/api/booking").then(async (response) => {
			if (!response.ok) throw new Error();
			return response.json() as Promise<{ events: BookingEvent[]; username: string | null; currentUser: BookingHost; canManageHosts: boolean }>;
		}).then(async (data) => {
			if (active) { setEvents(data.events); setUsername(data.username ?? ""); setHosts([data.currentUser]); setCurrentUserId(data.currentUser.id); }
			if (!data.canManageHosts) return;
			const response = await authFetch("/api/accounts");
			if (!response.ok) { if (active) toast.error(t("booking.hostListFailed")); return; }
			const accounts = await response.json() as { accounts: (BookingHost & { disabled: boolean; calendarEnabled?: boolean })[] };
			if (active) { setHosts([data.currentUser, ...accounts.accounts.filter((account) => !account.disabled && account.calendarEnabled !== false && account.id !== data.currentUser.id).map(({ id, name, email, hasAvatar }) => ({ id, name, email, hasAvatar }))]); setCanManageHosts(true); }
		})
			.catch(() => { if (active) toast.error(t("booking.loadFailed")); })
			.finally(() => { if (active) setLoading(false); });
		return () => { active = false; };
	}, [t]);

	useEffect(() => {
		if (panelOpen || !form) return;
		const timeout = window.setTimeout(() => { setForm(null); setEditingId(null); }, 320);
		return () => window.clearTimeout(timeout);
	}, [panelOpen, form]);

	function revealPanel() { setPanelOpen(false); requestAnimationFrame(() => requestAnimationFrame(() => setPanelOpen(true))); }
	function startCreate() { if (!currentUserId) return; setEditingId(null); setForm(emptyBookingForm(getUserTimeZone(), currentUserId)); setMenuId(null); revealPanel(); }
	function startEdit(event: BookingEvent) { setEditingId(event.isTemplate ? null : event.id); setForm({ ...formFromEvent(event), enabled: event.isTemplate ? true : event.enabled }); setMenuId(null); if (!panelOpen) revealPanel(); }
	function closeEditor() { setPanelOpen(false); }

	async function save() {
		if (!form) return;
		setSaving(true);
		try {
			const response = await authFetch(editingId ? `/api/booking/${editingId}` : "/api/booking", { method: editingId ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
			const data = await response.json() as { event?: BookingEvent; error?: string };
			if (!response.ok || !data.event) { toast.error(data.error ?? t("booking.saveFailed")); return; }
			setEvents((current) => editingId ? current.map((item) => item.id === editingId ? data.event! : item) : [...current, data.event!]);
			closeEditor();
			toast.success(editingId ? t("booking.saved") : t("booking.created"));
		} catch { toast.error(t("booking.saveFailed")); }
		finally { setSaving(false); }
	}

	async function setEnabled(event: BookingEvent, enabled: boolean) {
		if (event.isTemplate && !enabled) return;
		if (event.isTemplate) setSavingTemplateId(event.id);
		try {
			const response = await authFetch(event.isTemplate ? "/api/booking" : `/api/booking/${event.id}`, { method: event.isTemplate ? "POST" : "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...formFromEvent(event), enabled }) });
			const data = await response.json() as { event?: BookingEvent; error?: string };
			if (!response.ok || !data.event) throw new Error(data.error);
			setEvents((current) => event.isTemplate ? [...current, data.event!] : current.map((item) => item.id === event.id ? data.event! : item));
			if (editingId === event.id && form) setForm({ ...form, enabled });
			setMenuId(null);
		} catch { toast.error(event.isTemplate ? t("booking.enableFailed") : t("booking.updateFailed")); }
		finally { if (event.isTemplate) setSavingTemplateId(null); }
	}

	async function remove(event: BookingEvent) {
		if (!await confirmDestructive(t("booking.deleteConfirm", { name: event.name }))) return;
		try {
			const response = await authFetch(`/api/booking/${event.id}`, { method: "DELETE" });
			if (!response.ok) throw new Error();
			setEvents((current) => current.filter((item) => item.id !== event.id));
			if (editingId === event.id) closeEditor();
			setMenuId(null);
		} catch { toast.error(t("booking.deleteFailed")); }
	}

	async function copyLink(event: BookingEvent) {
		if (!username) { toast.error(t("booking.usernameUnavailable")); return; }
		try { await navigator.clipboard.writeText(`${window.location.origin}/c/${username}/${event.slug}`); toast.success(t("booking.linkCopied")); }
		catch { toast.error(t("booking.copyFailed")); }
	}

	const blocksLabel = t("booking.blocks.open");

	return <div className={clsx("flex h-full min-h-0 flex-col bg-canvas pl-3 max-md:pl-0 transition-[gap] duration-200 ease-in-out motion-reduce:transition-none lg:flex-row", minimal ? "gap-0" : "gap-3")}>
		<AppToaster />
		<UnavailableTimesDialog open={blocksOpen} onOpenChange={setBlocksOpen} />
		{loading && <RouteLoadingBarPortal />}
		{headerTarget && createPortal(
			<div className="flex min-w-0 flex-1 items-center justify-between gap-3">
				<h1 className="truncate text-xl font-semibold text-fg">{t("calendar.bookings")}</h1>
				<div className="flex shrink-0 items-center gap-2 max-md:pr-2">
					<Tooltip label={blocksLabel}>
						<IconButton type="button" aria-label={blocksLabel} title={blocksLabel} onClick={() => setBlocksOpen(true)} className={headerButtonClass}>
							<Ban className="h-5 w-5" aria-hidden="true" />
						</IconButton>
					</Tooltip>
					<Button asChild variant="round" size="round" className={headerButtonClass}>
						<Link href={`/c/${username}`} target="_blank" rel="noopener noreferrer" aria-label={t("booking.openPage", { name: username })}>
							<ExternalLink size={20} aria-hidden="true" />
						</Link>
					</Button>
					<Button type="button" onClick={startCreate} disabled={!currentUserId} className={clsx("rounded-full", mobilePrimaryActionClass)}>
						<Plus size={18} aria-hidden="true" />{t("booking.newEvent")}
					</Button>
				</div>
			</div>,
			headerTarget,
		)}
		<UpcomingSidebar />
		<section className="min-h-0 min-w-0 flex-1 overflow-hidden overscroll-contain max-md:rounded-t-3xl max-md:bg-surface">
			<div className="flex h-full min-h-0 min-w-0">
				<div className="min-w-0 flex-1 overflow-y-auto overscroll-contain scrollbar-gutter-stable">
					<div className="mx-auto max-w-6xl px-5 md:px-8">
						<section aria-label={t("booking.events")} className="space-y-1 pt-3 max-md:pb-24">
							{loading ? <BookingListSkeleton /> : listEvents.length === 0 ? (
								<div className="rounded-2xl border border-dashed border-line-strong bg-surface px-6 py-12 text-center">
									<CalendarDays className="mx-auto mb-3 h-8 w-8 text-fg-subtle" aria-hidden="true" />
									<h2 className="font-medium text-fg">{t("booking.none")}</h2>
									<p className="mt-1 text-sm text-fg-muted">{t("booking.noneHint")}</p>
								</div>
							) : listEvents.map((event, i) => (
								<article key={event.id} className={clsx("relative flex flex-wrap items-center gap-4 rounded-md bg-surface px-5 py-5 max-md:gap-3 max-md:rounded-none max-md:border-b max-md:border-line-subtle max-md:px-0 max-md:py-4 max-md:last:border-b-0", !event.enabled && "opacity-65", i === 0 && "rounded-t-3xl")}>
									<div className="flex min-w-0 flex-1 items-start gap-4">
										<span className={clsx("mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border", event.enabled ? "border-primary bg-primary text-on-fill" : "border-line-strong")}>
											{event.enabled && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
										</span>
										<div className="min-w-0">
											<Button type="button" variant="ghost" onClick={() => startEdit(event)} className="h-auto min-w-0 justify-start whitespace-normal rounded-lg px-0 py-0 text-left text-lg font-semibold text-fg hover:bg-transparent hover:text-accent max-md:text-base">{event.name}</Button>
											{event.description && <p className="mt-1 line-clamp-2 whitespace-pre-wrap text-sm text-fg-body">{event.description}</p>}
											<p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-fg-muted">
												<span className="inline-flex items-center gap-1"><Clock3 className="h-3.5 w-3.5" aria-hidden="true" />{durationLabel(event.durationMinutes, t)}</span>
												<span>·</span>
												<span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5" aria-hidden="true" />{event.location || t("booking.noLocation")}</span>
											</p>
											<p className="mt-2 text-sm text-fg-muted">{availabilityLabel(event, t)}</p>
										</div>
									</div>
									<div className="ml-auto flex items-center gap-2 max-md:ml-9 max-md:w-full">
										{event.enabled ? <>
											<Button type="button" variant="outline" onClick={() => void copyLink(event)} className={rowActionClass}>
												<Copy className="h-4 w-4" aria-hidden="true" />{t("booking.copyLink")}
											</Button>
											{username && <Button asChild variant="round" size="round" aria-label={t("booking.openPage", { name: event.name })}>
												<Link href={`/c/${username}/${event.slug}`} target="_blank" rel="noopener noreferrer"><ExternalLink className="h-4 w-4" aria-hidden="true" /></Link>
											</Button>}
										</> : <Button type="button" variant="outline" disabled={event.isTemplate && savingTemplateId !== null} onClick={() => void setEnabled(event, true)} className={rowActionClass}>
											{savingTemplateId === event.id ? t("booking.turningOn") : t("booking.turnOn")}
										</Button>}
										{!event.isTemplate && <DropdownMenu open={menuId === event.id} onOpenChange={(open) => setMenuId(open ? event.id : null)}>
											<DropdownMenuTrigger asChild>
												<IconButton aria-label={t("booking.moreOptions", { name: event.name })}><MoreHorizontal className="h-5 w-5" aria-hidden="true" /></IconButton>
											</DropdownMenuTrigger>
											<DropdownMenuContent align="end">
												<DropdownMenuItem onSelect={() => startEdit(event)}>{t("booking.edit")}</DropdownMenuItem>
												<DropdownMenuItem onSelect={() => void setEnabled(event, !event.enabled)}>{event.enabled ? t("booking.turnOff") : t("booking.turnOn")}</DropdownMenuItem>
												<DropdownMenuSeparator />
												<DropdownMenuItem destructive onSelect={() => void remove(event)}>{t("common.delete")}</DropdownMenuItem>
											</DropdownMenuContent>
										</DropdownMenu>}
									</div>
								</article>
							))}
						</section>
					</div>
				</div>
				{form && <BookingEditor form={form} open={panelOpen} editingId={editingId} username={username} hosts={hosts} canManageHosts={canManageHosts} currentUserId={currentUserId} saving={saving} onChange={setForm} onClose={closeEditor} onSave={() => void save()} onDelete={() => { const event = events.find((item) => item.id === editingId); if (event) void remove(event); }} onToggleEnabled={() => { const event = events.find((item) => item.id === editingId); if (event) void setEnabled(event, !event.enabled); }} onClosed={() => { if (!panelOpen) { setForm(null); setEditingId(null); } }} />}
			</div>
		</section>
	</div>;
}
