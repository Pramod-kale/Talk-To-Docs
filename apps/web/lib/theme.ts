/** Remembers the look the user chose. A cookie, so the page is right from the first moment. */
export const THEME_COOKIE = "theme";

export const themes = ["light", "dark", "system"] as const;
export type Theme = (typeof themes)[number];

/** Without a choice, the app follows the computer. */
export const themeFrom = (value?: string): Theme => themes.find((t) => t === value) ?? "system";
