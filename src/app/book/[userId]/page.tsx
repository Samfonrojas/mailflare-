"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowRight, Clock3, MapPin } from "@/components/icons";
import { useLanguage } from "@/components/language-provider";
import { useBranding } from "@/components/branding-provider";
import { Button } from "@/design-system";
import { RouteLoadingBar } from "@/components/route-loading-bar";
import type { PublicBookingEvent } from "./types";
import { BookingListSkeleton } from "./booking-list-skeleton";

export default function PublicBookingListPage() {
	const { t } = useLanguage();
	const branding = useBranding();
	const params = useParams();
	const userId = typeof params.userId === "string" ? params.userId : undefined;
	const username = typeof params.username === "string" ? params.username : undefined;
	const query = username ? `username=${encodeURIComponent(username)}` : `userId=${encodeURIComponent(userId ?? "")}`;
	const [name, setName] = useState("");
	const [events, setEvents] = useState<PublicBookingEvent[]>([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState("");
	useEffect(() => {
		let active = true;
		void fetch(`/api/public/booking?${query}`).then(async (response) => {
			if (!response.ok) throw new Error();
			return response.json() as Promise<{ name: string; events: PublicBookingEvent[] }>;
		}).then((data) => { if (active) { setName(data.name); setEvents(data.events); } }).catch(() => { if (active) setError(t("public.listUnavailable")); }).finally(() => { if (active) setLoading(false); });
		return () => { active = false; };
	}, [query, t]);
	return <main className="page-transition-enter flex min-h-dvh flex-col bg-canvas p-4 pt-[max(1rem,env(safe-area-inset-top))] pr-[max(1rem,env(safe-area-inset-right))] pb-[max(1rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] text-fg lg:pt-[max(3rem,env(safe-area-inset-top))]">
		{loading && <RouteLoadingBar />}
		<div className="mx-auto flex w-full max-w-2xl flex-1 flex-col">
			<div className="mb-7"><h1 className="text-2xl font-semibold md:text-3xl">{name ? t("public.bookMeetingWith", { name }) : t("public.bookMeeting")}</h1><p className="mt-2 text-sm text-fg-muted">{t("public.chooseMeeting")}</p></div>
			{loading ? <BookingListSkeleton /> : error ? <p className="rounded-3xl border border-line bg-surface p-6 text-sm text-fg-body">{error}</p> : events.length === 0 ? <p className="rounded-3xl border border-line bg-surface p-6 text-sm text-fg-body">{t("public.noMeetings")}</p> : <div className="page-transition-enter space-y-3">{events.map((event) => <Button key={event.id} asChild variant="outline" className="h-auto w-full justify-start gap-4 rounded-2xl p-5 text-left">
				<Link href={username ? `/c/${username}/${event.slug}` : `/book/${userId}/${event.id}`}>
					<span className="min-w-0 flex-1">
						<span className="block font-semibold text-fg">{event.name}</span>
						{event.description && <span className="mt-1 line-clamp-2 whitespace-pre-wrap text-sm text-fg-body">{event.description}</span>}
						<span className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-fg-muted">
							<span className="inline-flex items-center gap-1"><Clock3 className="h-4 w-4" />{t("public.minutesLong", { count: event.durationMinutes })}</span>
							{event.location && <span className="inline-flex items-center gap-1"><MapPin className="h-4 w-4" />{event.location}</span>}
						</span>
					</span>
					<ArrowRight className="h-5 w-5 shrink-0 text-fg-muted" aria-hidden="true" />
				</Link>
			</Button>)}</div>}
			<div className="mt-auto flex min-w-0 flex-wrap items-center justify-between gap-3 pt-10 text-fg-body">
				<img src={branding.iconUrl} width={24} height={24} alt={branding.appName || "Mailflare"} />
				<span className="truncate font-semibold">{branding.appName}</span>
			</div>
		</div>
	</main>;
}
