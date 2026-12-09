// Design tokens as TypeScript. The same values live in app/globals.css (@theme).
// tokens.test.ts keeps the two in step.

/** Font sizes in px. Nothing is under 12. */
export const TYPE_SCALE = {
  "caption": 12,
  "body-sm": 13,
  "body": 14,
  "lead": 15,
  "title-sm": 16,
  "title": 18,
  "heading": 22,
  "display": 28,
} as const

/** Big sizes for the landing page, sign-in page, clock and the 404. Not for app screens. */
export const BIG_SCALE = {
  "stat": 32,
  "hero-sm": 40,
  "hero": 60,
  "giant": 80,
} as const

export type TypeName = keyof typeof TYPE_SCALE

/** Named colors. Hex is lower case so the test can match it in the CSS. */
export const PALETTE = {
  "ink": "#131a16",
  "ink-strong": "#0b110d",
  "ink-body": "#1a241e",
  "ink-soft": "#364239",
  "ink-muted": "#56655b",
  "line": "#e0e7e2",
  "line-strong": "#c8d3cb",
  "surface": "#ffffff",
  "surface-subtle": "#f6f8f6",
  "surface-sunken": "#e9efeb",
  "surface-hover": "#f0f4f1",
  "info": "#2d6cb5",
  "info-ink": "#1f4e79",
  "info-tint": "#eaf2fb",
  "success": "#1e7a3c",
  "success-tint": "#e6f4ea",
  "success-line": "#cde7d4",
  "warning": "#8a5e0c",
  "warning-tint": "#fdf8ee",
  "warning-line": "#f5e0be",
  "danger": "#b03a3a",
  "danger-tint": "#fdf6f6",
  "danger-line": "#f0d9d9",
  /** The two colors of the logo. The sign-in page glows use them. */
  "brand-red": "#fe0101",
  "brand-green": "#028805",
  /** Icons, chart bars that are "now", the middle of the dark band. */
  "ink-mid": "#2c3a31",
  /** Swatches and dots only. Not for text: 3.1:1 on white. */
  "ink-subtle": "#85938a",
  /** Chart bars and empty steps. Never text. */
  "ink-faint": "#c5d0c8",
  /** Text and lines on the dark side menu and dark band. Use with /opacity for softer. */
  "on-dark": "#ffffff",
  /** Dimming behind a dialog. Always with /opacity. */
  "scrim": "#000000",
  /** The hue of every shadow. Always with a low alpha. */
  "shadow": "#12251a",
  /** Status tag fills: stronger than the -tint panel backgrounds. */
  "success-soft": "#e3f3e8",
  /** The live "checked in" dot on the dark clock card. */
  "success-bright": "#2fa75c",
  "warning-soft": "#fbf0d9",
  "danger-soft": "#fbe4e4",
  "neutral-soft": "#e9ede9",
  /** A step that is moving but waits on someone outside (ordered, awaiting collection). */
  "progress": "#3730a3",
  "progress-soft": "#e0e7ff",
  /** Theme colours. These values are Deep green, the default theme. See THEMES. */
  "action": "#0b6b2e",
  "action-hover": "#085523",
  "action-soft": "#e4f0e7",
  "action-ink": "#0b6b2e",
  "rail": "#12251a",
  "rail-deep": "#0d1a12",
  "rail-ink": "#ffffff",
  "rail-muted": "#aab1ad",
  "rail-active": "#1d7c3f",
  "rail-active-ink": "#ffffff",
  "rail-edge": "#0d1a12",
  "band": "#12251a",
  "band-mid": "#1f3d2b",
  "band-ink": "#ffffff",
  "band-muted": "#c1c6c3",
  "band-button": "#1d7c3f",
  "band-button-ink": "#ffffff",
} as const

export type ColorName = keyof typeof PALETTE

/**
 * The three colour themes. A person picks one from their account menu and it is saved
 * on their account. `id` is the server's value; `attr` is set as data-theme on <html>.
 * Deep green is the default: its colours are PALETTE itself.
 */
export const THEMES = [
  { id: "DEEP_GREEN", attr: "deep-green", label: "Deep green" },
  { id: "LOGO_GREEN", attr: "logo-green", label: "Logo green" },
  { id: "LIGHT_MENU", attr: "light-menu", label: "Light menu" },
] as const

export type ThemeId = (typeof THEMES)[number]["id"]
export type ThemeAttr = (typeof THEMES)[number]["attr"]
export const DEFAULT_THEME: ThemeId = "DEEP_GREEN"

/** Only the colours each theme changes. globals.css has the same values. */
export const THEME_OVERRIDES: Record<Exclude<ThemeAttr, "deep-green">, Partial<Record<ColorName, string>>> = {
  "logo-green": {
    "ink": "#17191c",
    "ink-strong": "#0e1012",
    "ink-body": "#1c2733",
    "ink-soft": "#3d4756",
    "ink-muted": "#5f6b7c",
    "line": "#e4e9ef",
    "line-strong": "#cfd6e0",
    "surface-subtle": "#f7f9fb",
    "surface-sunken": "#eef1f5",
    "surface-hover": "#f1f4f8",
    "ink-mid": "#33373d",
    "ink-subtle": "#8a94a2",
    "ink-faint": "#c9d0d9",
    "shadow": "#1c2733",
    "neutral-soft": "#eceef1",
    "action": "#028805",
    "action-hover": "#026e04",
    "action-soft": "#e6f4e6",
    "action-ink": "#027004",
    "rail": "#17191c",
    "rail-deep": "#0e1012",
    "rail-active": "#028805",
    "rail-edge": "#0e1012",
    "band": "#17191c",
    "band-mid": "#33373d",
    "band-button": "#028805",
    "band-button-ink": "#ffffff",
    "rail-muted": "#abacad",
    "band-muted": "#c3c3c4",
  },
  "light-menu": {
    "ink": "#161816",
    "ink-strong": "#0e100e",
    "ink-body": "#1f2420",
    "ink-soft": "#3d423c",
    "ink-muted": "#5c605a",
    "line": "#e5e4dd",
    "line-strong": "#d0cec5",
    "surface-subtle": "#f8f8f5",
    "surface-sunken": "#ecece6",
    "surface-hover": "#f3f3ee",
    "ink-mid": "#33362f",
    "ink-subtle": "#8b8e86",
    "ink-faint": "#cfd0c8",
    "shadow": "#28261c",
    "neutral-soft": "#ecece6",
    "action": "#067a2e",
    "action-hover": "#05631f",
    "action-soft": "#e5f2e8",
    "action-ink": "#066b28",
    "rail": "#ffffff",
    "rail-deep": "#ffffff",
    "rail-ink": "#1f2420",
    "rail-active": "#e5f2e8",
    "rail-active-ink": "#05591f",
    "rail-edge": "#e5e4dd",
    "band": "#e8f2ea",
    "band-mid": "#dcebdf",
    "band-ink": "#131a16",
    "band-button": "#067a2e",
    "band-button-ink": "#ffffff",
    "rail-muted": "#4b5049",
    "band-muted": "#3f4b42",
  },
}

/** The full palette of one theme. */
export function themePalette(attr: ThemeAttr): Record<ColorName, string> {
  return attr === "deep-green" ? { ...PALETTE } : { ...PALETTE, ...THEME_OVERRIDES[attr] }
}

/**
 * Colors that are content or decoration, not the interface palette. They stay fixed
 * when the palette changes, on purpose: an avatar keeps its tint, a highlight in saved
 * minutes prints the same, the Sales Hub ring stays a rainbow. Kept here so that every
 * color in the client lives in lib/design.
 */
export const DECOR = {
  /** Initials fallback for people with no photo. Every pair clears 4.5:1. */
  avatarTints: [
    { bg: "#e7edf7", fg: "#33507a" },
    { bg: "#e8f0ea", fg: "#3a5c43" },
    { bg: "#f5ebe4", fg: "#7a4e2e" },
    { bg: "#eeeaf6", fg: "#4f3d78" },
    { bg: "#e5f0f1", fg: "#2f5b60" },
    { bg: "#f6e9ec", fg: "#7a3b4c" },
  ],
  /** Sales Hub button: ring (closes on its first hue) and click burst. */
  rainbowRing: ["#f43f5e", "#f97316", "#eab308", "#22c55e", "#06b6d4", "#6366f1", "#d946ef", "#f43f5e"],
  rainbowBurst: ["#f43f5e", "#f97316", "#eab308", "#22c55e", "#06b6d4", "#6366f1"],
  /** The way back from the Sales Hub: the same hues, dark. */
  darkRainbowRing: ["#7f1d1d", "#7c2d12", "#713f12", "#14532d", "#164e63", "#312e81", "#7f1d1d"],
  darkRainbowBurst: ["#7f1d1d", "#7c2d12", "#713f12", "#14532d", "#164e63", "#312e81"],
  /** Minutes highlight colors. The server's RICH_HIGHLIGHTS: the PDF prints exactly these. */
  highlights: { yellow: "#FEF08A", green: "#BBF7D0", blue: "#BFDBFE", pink: "#FBCFE8" },
  /** The landing page (not in use yet). */
  landing: { green: "#7bc894", yellow: "#e5c170", featureIdle: "#a8b0ba" },
} as const

/** A named palette color as a CSS value, for inline styles: cssVar("ink") is "var(--color-ink)". */
export const cssVar = (name: ColorName): string => `var(--color-${name})`

/** Text and background pairs that are used together. Each must pass WCAG AA. */
export const TEXT_ON_SURFACE_PAIRS: ReadonlyArray<readonly [ColorName, ColorName]> = [
  ["ink", "surface"],
  ["ink-body", "surface"],
  ["ink-soft", "surface"],
  ["ink-muted", "surface"],
  ["ink-muted", "surface-subtle"],
  ["ink-muted", "surface-sunken"],
  ["ink-muted", "surface-hover"],
  ["surface", "ink"],
  ["surface", "ink-strong"],
  ["danger", "surface"],
  ["danger", "danger-tint"],
  ["warning", "surface"],
  ["warning", "warning-tint"],
  ["success", "surface"],
  ["success", "success-tint"],
  ["info", "surface"],
  ["info-ink", "info-tint"],
  ["surface", "info"],
  ["on-dark", "ink"],
  ["on-dark", "ink-mid"],
  ["success", "success-soft"],
  ["warning", "warning-soft"],
  ["danger", "danger-soft"],
  ["ink", "neutral-soft"],
  ["progress", "progress-soft"],
  ["info-ink", "info-tint"],
  ["on-dark", "action"],
  ["on-dark", "action-hover"],
  ["action-ink", "surface"],
  ["action-ink", "surface-hover"],
  ["action-ink", "action-soft"],
  ["rail-ink", "rail"],
  ["rail-ink", "rail-deep"],
  ["rail-muted", "rail-deep"],
  ["rail-active-ink", "rail-active"],
  ["band-ink", "band"],
  ["band-ink", "band-mid"],
  ["band-muted", "band-mid"],
  ["band-button-ink", "band-button"],
]

function channel(v: number): number {
  const s = v / 255
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
}

function luminance(hex: string): number {
  const h = hex.replace("#", "")
  const [r, g, b] = [0, 2, 4].map((i) => channel(parseInt(h.slice(i, i + 2), 16)))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** WCAG contrast ratio between two hex colors. */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}
