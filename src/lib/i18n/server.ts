import { getEnv } from "@/lib/cloudflare";
import { APP_LOCALE } from "./locales";
import { createTranslator, loadMessages } from "./utils";
import type { Locale, Messages } from "./types";

/** This fork always renders in Spanish, whatever the preference cookie says. */
export async function getRequestLocale(): Promise<Locale> {
	return APP_LOCALE;
}

/** Server-side catalog load through the static assets binding; Spanish when the catalog cannot be read. */
export async function loadServerMessages(locale: Locale): Promise<Partial<Messages> | undefined> {
	try {
		const assets = getEnv().ASSETS;
		return await loadMessages(locale, (path) => assets.fetch(new URL(path, "https://mailflare.local")));
	} catch (error) {
		console.warn(`Falling back to Spanish: ${error instanceof Error ? error.message : error}`);
		return loadMessages(APP_LOCALE);
	}
}

// For server components and route handlers; client components use `useLanguage()`.
export async function getServerTranslator() {
	return createTranslator(APP_LOCALE, await loadServerMessages(APP_LOCALE));
}
