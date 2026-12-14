/** The app's build is identified by the hashed entry script named in index.html; a new deploy changes it. */
export const entryScriptOf = (html: string): string | null => /<script[^>]+type="module"[^>]+src="([^"]*\/assets\/[^"]+\.js)"/.exec(html)?.[1] ?? null;

/** True only when both builds are known and differ (never in development, where there is no hashed script). */
export const isNewVersion = (current: string | null, latest: string | null) => !!current && !!latest && current !== latest;

export const VERSION_CHECK_MS = 5 * 60_000;
