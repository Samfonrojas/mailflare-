import { cookies } from "next/headers";
import { getEnv } from "@/lib/cloudflare";
import { LOCALE_COOKIE, createTranslator, loadMessages, resolveLocale } from "./utils";
import { APP_LOCALE } from "./locales";
import type { Locale, Messages } from "./types";

/** The locale chosen in the preference cookie, for server code that must render in it. */
export async function getRequestLocale() {
	return resolveLocale((await cookies()).get(LOCALE_COOKIE)?.value);
}

/** Server-side catalog load through the static assets binding; falls back to Spanish when the catalog cannot be read. */
export async function loadServerMessages(locale: Locale): Promise<Partial<Messages> | undefined> {
	const read = (path: string) => getEnv().ASSETS.fetch(new URL(path, "https://mailflare.local"));
	try {
		return await loadMessages(locale, read);
	} catch (error) {
		console.warn(`Falling back to Spanish: ${error instanceof Error ? error.message : error}`);
		try {
			return locale === APP_LOCALE ? undefined : await loadMessages(APP_LOCALE, read);
		} catch {
			return undefined;
		}
	}
}

// For server components and route handlers; client components use `useLanguage()`.
export async function getServerTranslator() {
	const locale = await getRequestLocale();
	return createTranslator(locale, await loadServerMessages(locale));
}
