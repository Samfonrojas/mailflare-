"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { DEFAULT_LOCALE, createTranslator, getDirection, isLocaleLocked, loadMessages, resolveLocale, serializeLocaleCookie } from "@/lib/i18n/utils";
import type { Locale, Messages } from "@/lib/i18n/types";
import type { LanguageState } from "./language-provider-types";

const LanguageContext = createContext<LanguageState>({
	locale: DEFAULT_LOCALE,
	localeLocked: false,
	setLocale: () => undefined,
	t: createTranslator(DEFAULT_LOCALE),
});

type Active = { locale: Locale; messages?: Partial<Messages> };

/**
 * `initialMessages` is the catalog for `initialLocale`, loaded on the server so the first render is already
 * translated. English needs none; it is bundled. Other catalogs load on demand when the language changes.
 */
export function LanguageProvider({ initialLocale, initialMessages, localeLocked: lockedProp = false, children }: { initialLocale: Locale; initialMessages?: Partial<Messages>; localeLocked?: boolean; children: ReactNode }) {
	const [active, setActive] = useState<Active>({ locale: initialLocale, messages: initialMessages });
	const latestRequest = useRef(0);
	const localeLocked = lockedProp || isLocaleLocked();

	const setLocale = useCallback((next: Locale) => {
		if (lockedProp || isLocaleLocked()) return;
		const nextLocale = resolveLocale(next);
		const request = ++latestRequest.current;
		void loadMessages(nextLocale).then((messages) => {
			if (request !== latestRequest.current) return;
			// Preference cookies can be disabled; the selection still works for this session.
			try {
				document.cookie = serializeLocaleCookie(nextLocale, window.location.protocol === "https:");
			} catch {
				// Keep the in-memory preference when cookie storage is unavailable.
			}
			document.documentElement.lang = nextLocale;
			document.documentElement.dir = getDirection(nextLocale);
			setActive({ locale: nextLocale, messages });
		}).catch(() => undefined);
	}, []);

	useEffect(() => {
		if (!localeLocked) return;
		document.documentElement.lang = active.locale;
		document.documentElement.dir = getDirection(active.locale);
	}, [localeLocked, active.locale]);

	const value = useMemo<LanguageState>(
		() => ({ locale: active.locale, localeLocked, setLocale, t: createTranslator(active.locale, active.messages) }),
		[active, localeLocked, setLocale],
	);

	return (
		<LanguageContext.Provider value={value}>
			{children}
		</LanguageContext.Provider>
	);
}

export function useLanguage() {
	return useContext(LanguageContext);
}
