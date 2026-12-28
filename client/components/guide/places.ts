/**
 * Finds the places a guide lights up: elements with `data-guide="name"`, or on an ordinary page
 * a part every page has, like its title or a button with known words (see `lib/guides/pages.ts`).
 */

const hasSize = (el: Element) => {
  const { width, height } = el.getBoundingClientRect()
  return width > 0 && height > 0
}

const all = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)]
const startsWith = (words: string) => (el: HTMLElement) => (el.textContent ?? "").trim().startsWith(words)

/** Places by kind, in the order they are tried. */
const KINDS: Record<string, (words: string) => (HTMLElement | null)[]> = {
  title: () => all("main h1"),
  table: () => all('main [data-guide~="table"]'),
  tabs: () => all('main [role="tablist"]'),
  section: () => all("main section:not([data-start-here])"),
  // The row of boxes, not only the first one.
  stats: () => all("main [data-stat]").map((el) => el.parentElement),
  button: (words) => all("main button, main a").filter(startsWith(words)),
  label: (words) => [
    ...all("main [aria-label]").filter((el) => el.getAttribute("aria-label")!.startsWith(words)),
    ...all("main label").filter(startsWith(words)).map((el) => el.parentElement),
  ],
  panel: (words) =>
    all("main h2, main h3, main [data-panel-title]").filter(startsWith(words)).map((el) => el.closest<HTMLElement>("section, .border")),
}

/** A table draws its rows twice, for a wide and a narrow screen. Only one of them has a size. */
export function findPlace(at: string): HTMLElement | null {
  const [kind, words = ""] = at.split(/:(.*)/)
  const found = Object.hasOwn(KINDS, kind) ? KINDS[kind](words) : all(`[data-guide~="${at}"]`)
  return found.find((el) => el !== null && hasSize(el)) ?? null
}

export const isPlaceThere = (at: string) => findPlace(at) !== null
