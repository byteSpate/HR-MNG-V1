/**
 * Filled colours and their hover, in one place.
 *
 * Every filled colour in the palette has exactly one hover colour, named
 * `<colour>-hover` (action and action-hover, rail-active and rail-active-hover,
 * and so on). A component never picks a hover of its own: it takes the whole
 * string from here, so a green thing always hovers to a darker green, in every
 * theme.
 *
 * The design check (tools/design-ratchet.mjs, rule `fillHover`) fails on any
 * hover over one of these colours that is not its own `-hover` colour.
 */
export const FILL = {
  /** Main buttons. */
  action: "bg-action text-on-dark hover:bg-action-hover hover:text-on-dark",
  /** A side menu item that is not the page you are on. */
  railItem: "text-rail-muted hover:bg-rail-hover hover:text-rail-ink active:bg-rail-hover active:text-rail-ink",
  /** The side menu item for the page you are on. `data-active:` beats the menu's own colours. */
  railActive:
    "bg-rail-active text-rail-active-ink hover:bg-rail-active-hover hover:text-rail-active-ink active:bg-rail-active-hover active:text-rail-active-ink data-active:bg-rail-active data-active:text-rail-active-ink data-active:hover:bg-rail-active-hover",
  /** A button on the welcome band or the time clock. */
  bandButton: "bg-band-button text-band-button-ink hover:bg-band-button-hover hover:text-band-button-ink",

  /** Solid status buttons: white text on green, amber or red. Same in every theme. */
  success: "bg-success text-on-dark hover:bg-success-hover hover:text-on-dark",
  warning: "bg-warning text-on-dark hover:bg-warning-hover hover:text-on-dark",
  danger: "bg-danger text-on-dark hover:bg-danger-hover hover:text-on-dark",

  /** Quiet status buttons: coloured text, and a light tint of the same colour on hover. */
  successQuiet: "text-success hover:bg-success-tint hover:text-success",
  warningQuiet: "text-warning hover:bg-warning-tint hover:text-warning",
  dangerQuiet: "text-danger hover:bg-danger-tint hover:text-danger",
} as const
