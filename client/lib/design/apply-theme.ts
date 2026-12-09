import { DEFAULT_THEME, THEMES, type ThemeAttr, type ThemeId } from "./tokens"

/** This device's copy of the person's theme, so the first paint is already right. */
export const THEME_STORAGE_KEY = "bs-theme"

export function themeAttr(id: ThemeId | null | undefined): ThemeAttr {
  return (THEMES.find((t) => t.id === id) ?? THEMES.find((t) => t.id === DEFAULT_THEME)!).attr
}

/**
 * Sets the theme on <html> and keeps this device's copy. The account holds the real
 * choice; the copy only stops a flash of the default colours on the next page load.
 */
export function applyTheme(id: ThemeId | null | undefined): void {
  const attr = themeAttr(id)
  document.documentElement.setAttribute("data-theme", attr)
  try {
    localStorage.setItem(THEME_STORAGE_KEY, attr)
  } catch {
    // Private mode or storage turned off: the theme still applies, it is just not remembered here.
  }
}

/**
 * Runs in <head> before the page paints (see the Next.js guide "Preventing flash before
 * hydration"). It only accepts a known theme name, so a bad stored value is ignored.
 */
export const THEME_BOOT_SCRIPT = `(function(){try{var t=localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)});if(${JSON.stringify(
  THEMES.map((t) => t.attr)
)}.indexOf(t)>-1)document.documentElement.setAttribute("data-theme",t)}catch(e){}})()`
