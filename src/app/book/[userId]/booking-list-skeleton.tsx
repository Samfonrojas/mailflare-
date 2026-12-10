"use client";

import { useLanguage } from "@/components/language-provider";
import { Skeleton } from "@/design-system";

export function BookingListSkeleton() {
	const { t } = useLanguage();
	return <div role="status" aria-label={t("public.loadingMeetings")} className="space-y-3">
		<span className="sr-only">{t("public.loadingMeetingsEllipsis")}</span>
		{[0, 1, 2].map((item) => <div key={item} className="rounded-3xl border border-line-subtle bg-surface p-5 motion-safe:animate-pulse">
			<Skeleton className="h-5 w-2/3" />
			<Skeleton className="mt-4 h-3 w-5/6" />
			<Skeleton className="mt-3 h-3 w-1/3" />
		</div>)}
	</div>;
}
