/**
 * The click effect for the Sales Hub buttons: a ripple from the button's edge,
 * then confetti that pops out from under the button and falls into the page.
 *
 * - It draws in one fixed layer on <body>, not inside the button. Clicking
 *   changes the page, and the button is removed with the old page; a layer on
 *   <body> keeps playing while the new page appears.
 * - Colours are read from the theme at click time (`--color-confetti-1..5`), so
 *   Deep green and Light menu throw greens and Legacy throws greys. Never red:
 *   red means a problem.
 * - Web Animations on transform and opacity only, so it stays smooth while the
 *   next page loads. Every piece removes itself when its animation ends.
 * - Nothing runs when the person has asked their device for less motion.
 */

const LAYER_ID = "celebrate-layer"
const PIECES = 22
const GRAVITY = 520 // px per second squared
const EASE_OUT = "cubic-bezier(0.23, 1, 0.32, 1)"

function layer(): HTMLElement {
  let el = document.getElementById(LAYER_ID)
  if (!el) {
    el = document.createElement("div")
    el.id = LAYER_ID
    el.setAttribute("aria-hidden", "true")
    Object.assign(el.style, { position: "fixed", inset: "0", pointerEvents: "none", zIndex: "60" })
    document.body.append(el)
  }
  return el
}

function themeColours(): string[] {
  const css = getComputedStyle(document.documentElement)
  return [1, 2, 3, 4, 5].map((n) => css.getPropertyValue(`--color-confetti-${n}`).trim()).filter(Boolean)
}

const between = (a: number, b: number) => a + Math.random() * (b - a)

function addPiece(parent: HTMLElement, x: number, y: number, w: number, h: number, style: Partial<CSSStyleDeclaration>) {
  const el = document.createElement("span")
  Object.assign(el.style, {
    position: "absolute",
    left: `${x - w / 2}px`,
    top: `${y - h / 2}px`,
    width: `${w}px`,
    height: `${h}px`,
    willChange: "transform, opacity",
    ...style,
  })
  parent.append(el)
  return el
}

function removeWhenDone(el: HTMLElement, animation: Animation) {
  animation.finished.then(() => el.remove(), () => el.remove())
}

export function celebrate(target: HTMLElement) {
  if (typeof window === "undefined") return
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return

  const box = target.getBoundingClientRect()
  const colours = themeColours()
  if (colours.length === 0) return
  const root = layer()

  // Ripple: two rings spread out from the button's edge and fade.
  for (let i = 0; i < 2; i++) {
    const ring = addPiece(root, box.left + box.width / 2, box.top + box.height / 2, box.width, box.height, {
      borderRadius: "9999px",
      border: `2px solid ${colours[1] ?? colours[0]}`,
    })
    removeWhenDone(
      ring,
      ring.animate(
        [
          { transform: "scale(1)", opacity: 0.7 },
          { transform: `scale(${1.35 + i * 0.25}, ${2 + i * 0.6})`, opacity: 0 },
        ],
        { duration: 620, delay: i * 120, easing: EASE_OUT, fill: "backwards" }
      )
    )
  }

  // Confetti: a small pop out from under the button, then a fall into the page.
  // The button sits at the top of the screen, so anything thrown high would leave it.
  for (let i = 0; i < PIECES; i++) {
    const piece = addPiece(root, between(box.left + 10, box.right - 10), box.bottom - 4, between(5, 8), between(8, 12), {
      background: colours[i % colours.length],
      borderRadius: "1.5px",
    })
    const vx = between(-170, 170)
    const vy = -between(50, 140)
    const spin = between(-540, 540)
    const seconds = between(0.85, 1.1)
    const steps = 9
    const frames: Keyframe[] = []
    for (let k = 0; k <= steps; k++) {
      const t = (k / steps) * seconds
      const x = vx * t
      const y = vy * t + 0.5 * GRAVITY * t * t
      const fadeFrom = steps * 0.6
      frames.push({
        transform: `translate(${x}px, ${y}px) rotate(${(spin * k) / steps}deg) rotateY(${k * 70}deg)`,
        opacity: k < fadeFrom ? 1 : 1 - (k - fadeFrom) / (steps - fadeFrom),
      })
    }
    removeWhenDone(piece, piece.animate(frames, { duration: seconds * 1000, delay: 60 + i * 6, easing: "linear", fill: "backwards" }))
  }
}
